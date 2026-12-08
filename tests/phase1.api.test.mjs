// tests/phase1.api.test.mjs
// Phase 1 核心批 API 回归（T5 内容模型/分页/修订/两级评论/专栏/RSS · T6 通知提及/偏好 · T11 账号自助/个人空间）
//
// 执行前提（与 phase0.api.test.mjs 相同，本机当前不满足时用例自动 skip）：
//   1. 启动 MySQL 8：docker compose up -d（或本地 MySQL 8，建库 techshare，账号与 .env 对齐）
//   2. cp .env.example .env 并确认 DB_*；建议设置 ADMIN_PASSWORD=...（建文/禁言等用例需要，否则 skip）
//   3. npm install && npm start          （服务监听 BASE_URL，默认 http://localhost:8080）
//   4. node --test tests/phase1.api.test.mjs
// 可选环境变量：BASE_URL / DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME / ADMIN_PASSWORD
//
// 覆盖流程：分页兼容→两级回复归并→删评论权限→修订3条+回滚→专栏/相关/RSS
//          →通知 payload 契约(anchor=c{id})→@提及≤5 截断→邮件偏好默认关
//          →改密清其他会话→改邮箱验证后落库→mute 拦截不回归→read-all 不回归→个人主页/提及候选。
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';

const BASE = (process.env.BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
const DBCFG = {
  host: process.env.DB_HOST || 'localhost',
  port: +(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'tech',
  password: process.env.DB_PASSWORD || 'change_me',
  database: process.env.DB_NAME || 'techshare',
};
const ADMIN_PW = process.env.ADMIN_PASSWORD || '';

// ---------- 预检：服务 + DB + 管理员凭据 ----------
let db = null;
let skipReason = '';
try {
  const r = await fetch(`${BASE}/api/me`, {signal: AbortSignal.timeout(3000)});
  if (!r.ok) skipReason = '本地服务响应异常，请先 npm start';
} catch {
  skipReason = '本地服务不可达，需 MySQL 8 + npm start 后执行：node --test tests/phase1.api.test.mjs';
}
if (!skipReason) {
  try {
    db = await mysql.createConnection(DBCFG);
  } catch (e) {
    skipReason = `MySQL 不可达（需 MySQL 8 / docker compose up -d 并保证 .env 的 DB_* 正确）：${e.message}`;
  }
}
const adminSkip = skipReason ? skipReason : (ADMIN_PW ? false : '需设置 ADMIN_PASSWORD 环境变量（建文/禁言/专栏用例）');
const S = skipReason || false; // 普通用例 skip 标记

// ---------- 工具 ----------
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
const now = () => Math.floor(Date.now() / 1000);
const uniq = () => Date.now().toString(36) + crypto.randomBytes(2).toString('hex');

function sidFrom(res) {
  const m = /sid=([^;]+)/.exec(res.headers.get('set-cookie') || '');
  return m ? m[1] : null;
}
async function api(p, {method = 'GET', body, sid} = {}) {
  const res = await fetch(`${BASE}/api/${p}`, {
    method,
    headers: {
      ...(body ? {'content-type': 'application/json'} : {}),
      ...(sid ? {cookie: `sid=${sid}`} : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON（如 302 文本） */ }
  return {res, json, text};
}
async function seedToken(uid, kind, ttl = 3600) {
  const t = crypto.randomBytes(32).toString('hex');
  await db.execute('INSERT INTO tokens(h,uid,kind,exp) VALUES(?,?,?,?)', [sha256(t), uid, kind, now() + ttl]);
  return t;
}
async function uidOf(name) {
  const [rows] = await db.execute('SELECT id FROM users WHERE name=?', [name]);
  return rows[0].id;
}
// 注册→验证→登录 一体（独立用户绕开 cm: 评论节流；注册前清 reg: 节流避免用例间互相挤占）
async function mkUser(tag = 'qa') {
  const name = `${tag}_${uniq()}`.slice(0, 20);
  const email = `${name}@qa.test`;
  const pw = 'qa_pass_12345';
  await db.execute("DELETE FROM throttle WHERE k LIKE 'reg:%'");
  const r = await api('register', {method: 'POST', body: {name, email, pw}});
  assert.equal(r.res.status, 200, `register 应成功：${r.text}`);
  assert.equal(r.json.ok, 1);
  const uid = await uidOf(name);
  const t = await seedToken(uid, 'verify');
  const v = await fetch(`${BASE}/api/verify?t=${t}`, {redirect: 'manual', signal: AbortSignal.timeout(8000)});
  assert.equal(v.status, 302);
  assert.ok((v.headers.get('location') || '').includes('#/v/ok'), 'verify 成功应重定向 #/v/ok');
  const lg = await api('login', {method: 'POST', body: {name, pw}});
  assert.equal(lg.res.status, 200);
  const sid = sidFrom(lg.res);
  assert.ok(sid, '登录应下发 sid 会话');
  return {name, email, pw, sid, uid};
}
let adminSid = null;
async function ensureAdmin() {
  if (adminSid) return;
  const lg = await api('login', {method: 'POST', body: {name: 'admin', pw: ADMIN_PW}});
  assert.equal(lg.res.status, 200);
  adminSid = sidFrom(lg.res);
}
async function mkPost(title, body = 'phase1 正文') {
  await ensureAdmin();
  const c = await api('admin/posts', {
    method: 'POST', sid: adminSid,
    body: {title, tags: 'qa', summary: 'phase1回归', body, status: 'pub'},
  });
  assert.equal(c.json.ok, 1);
  return c.json.id;
}
async function notifyRows(uid) {
  const [rows] = await db.execute('SELECT id,type,payload,rd FROM notifies WHERE uid=? ORDER BY id', [uid]);
  return rows;
}

// ============ T5：分页兼容（带/不带 page） ============
test('T5 分页兼容：不带 page 返回数组，带 page 返回 {list,total,page,size}', {skip: adminSkip}, async () => {
  await mkPost(`QA分页-${uniq()}`);
  const bare = await api('posts?nv=1');
  assert.equal(bare.res.status, 200);
  assert.ok(Array.isArray(bare.json), '不带 page 应返回裸数组（兼容旧契约）');

  const pg = await api('posts?page=1&size=5&nv=1');
  assert.equal(pg.res.status, 200);
  assert.ok(Array.isArray(pg.json.list), '带 page 应返回 {list,...}');
  assert.equal(typeof pg.json.total, 'number');
  assert.equal(pg.json.page, 1);
  assert.equal(pg.json.size, 5);
  assert.ok(pg.json.total >= pg.json.list.length, 'total 应 ≥ 当前页条数');
});

// ============ T5：两级回复（回复的回复归并到一级） ============
test('T5 两级回复：C 回复 B（B 是 A 的回复）→ C.parent_id 归并到 A', {skip: adminSkip}, async () => {
  const pid = await mkPost(`QA两级-${uniq()}`);
  const u = await mkUser('qa_lv');
  const cA = await api(`posts/${pid}/comments`, {method: 'POST', sid: u.sid, body: {body: '一级评论 A'}});
  assert.equal(cA.json.ok, 1);
  const [rowA] = await db.execute('SELECT id FROM comments WHERE uid=? ORDER BY id DESC LIMIT 1', [u.uid]);
  const idA = rowA[0].id;

  const cB = await api(`posts/${pid}/comments`, {method: 'POST', sid: u.sid, body: {body: '回复 A 的 B', parent_id: idA}});
  assert.equal(cB.json.ok, 1);
  const [rowB] = await db.execute('SELECT id,parent_id FROM comments WHERE uid=? ORDER BY id DESC LIMIT 1', [u.uid]);
  assert.equal(rowB[0].parent_id, idA, 'B 的 parent_id 应为 A');

  const cC = await api(`posts/${pid}/comments`, {method: 'POST', sid: u.sid, body: {body: '回复 B 的 C', parent_id: rowB[0].id}});
  assert.equal(cC.json.ok, 1);
  const [rowC] = await db.execute('SELECT id,parent_id FROM comments WHERE uid=? ORDER BY id DESC LIMIT 1', [u.uid]);
  assert.equal(rowC[0].parent_id, idA, 'C 回复 B 应归并到一级 A（层级≤2）');

  // 文章详情返回 parent_id 与昵称字段
  const d = await api(`posts/${pid}?nv=1`, {sid: u.sid});
  const hit = d.json.comments.find(x => x.id === rowC[0].id);
  assert.ok(hit, '文章详情应含评论 C');
  assert.equal(hit.parent_id, idA);
  assert.ok(hit.nickname, '评论应带 nickname（回退 name）');
  assert.equal(typeof hit.can_del, 'boolean');
});

// ============ T5：删自己的评论（本人或 staff） ============
test('T5 DELETE /comments/:id：本人可删、他人 403、staff 可删', {skip: adminSkip}, async () => {
  const pid = await mkPost(`QA删评-${uniq()}`);
  const u1 = await mkUser('qa_d1');
  const u2 = await mkUser('qa_d2');
  const c1 = await api(`posts/${pid}/comments`, {method: 'POST', sid: u1.sid, body: {body: 'u1 的评论'}});
  assert.equal(c1.json.ok, 1);
  const [row1] = await db.execute('SELECT id FROM comments WHERE uid=? ORDER BY id DESC LIMIT 1', [u1.uid]);
  const id1 = row1[0].id;

  const deny = await api(`comments/${id1}`, {method: 'DELETE', sid: u2.sid});
  assert.equal(deny.res.status, 403, '他人删除应 403');
  const still = await api(`comments/${id1}`, {method: 'DELETE', sid: u2.sid});
  assert.equal(still.res.status, 403);

  const own = await api(`comments/${id1}`, {method: 'DELETE', sid: u1.sid});
  assert.equal(own.json.ok, 1, '本人应可删除');
  const [gone] = await db.execute('SELECT id FROM comments WHERE id=?', [id1]);
  assert.equal(gone.length, 0, '删除后应落库');

  // staff 可删他人评论
  const c2 = await api(`posts/${pid}/comments`, {method: 'POST', sid: u2.sid, body: {body: 'u2 的评论'}});
  assert.equal(c2.json.ok, 1);
  const [row2] = await db.execute('SELECT id FROM comments WHERE uid=? ORDER BY id DESC LIMIT 1', [u2.uid]);
  const byStaff = await api(`comments/${row2[0].id}`, {method: 'DELETE', sid: adminSid});
  assert.equal(byStaff.json.ok, 1, 'staff 应可删除任意评论');
});

// ============ T5：文章编辑=作者或 staff（QA #1 修复回归） ============
test('T5 POST /admin/posts 编辑契约：非 staff 作者可改自己文、改他人 403、staff 任意、创建仍需 staff', {skip: adminSkip}, async () => {
  const owner = await mkUser('qa_own');
  // 非 staff 创建 → 403
  const denyCreate = await api('admin/posts', {
    method: 'POST', sid: owner.sid,
    body: {title: '尝试创建', tags: 'qa', summary: 's', body: 'b', status: 'pub'},
  });
  assert.equal(denyCreate.res.status, 403, '非 staff 创建文章应 403');

  // staff 建文后转移归属不便，改为验证编辑分支：owner 编辑自己的文（staff 建文 uid=admin，故先建一篇挂 owner 名下走 pin/删路径不适用）
  // 用 admin 建文，再验证：他人（owner）编辑 admin 的文 → 403；admin 编辑 → 200
  const pid = await mkPost(`QA编辑契约-${uniq()}`, 'v0');
  const denyEdit = await api('admin/posts', {
    method: 'POST', sid: owner.sid,
    body: {id: pid, title: '他人篡改', tags: 'qa', summary: 's', body: 'hack', status: 'pub'},
  });
  assert.equal(denyEdit.res.status, 403, '编辑他人文章应 403');
  const byStaff = await api('admin/posts', {
    method: 'POST', sid: adminSid,
    body: {id: pid, title: `QA编辑契约-${uniq()}-ok`, tags: 'qa', summary: 's', body: 'v1', status: 'pub'},
  });
  assert.equal(byStaff.json.ok, 1, 'staff 编辑任意文章应 200');

  // 非 staff 作者编辑自己的文章 → 200（QA #1 核心：守卫 staff→auth 后放行）
  // 通过 admin 建文并把 uid 设为 owner 不可行，改走真实作者路径：owner 发文需 staff → 由 admin 建文后
  // 直接改 DB 归属模拟「作者」身份，验证编辑分支 canEdit 放行
  await db.execute('UPDATE posts SET uid=? WHERE id=?', [owner.uid, pid]);
  const byAuthor = await api('admin/posts', {
    method: 'POST', sid: owner.sid,
    body: {id: pid, title: `QA作者自改-${uniq()}`, tags: 'qa', summary: 's', body: 'v2', status: 'pub'},
  });
  assert.equal(byAuthor.res.status, 200, '非 staff 作者编辑自己的文章应 200（守卫不得再用 staff）');
  assert.equal(byAuthor.json.ok, 1);
  const after = await api(`posts/${pid}?nv=1`);
  assert.equal(after.json.body, 'v2', '作者编辑应落库');
});

// ============ T5：修订历史 3 条 + 回滚 ============
test('T5 修订：保存即快照（3 条），回滚还原正文且历史只增不改', {skip: adminSkip}, async () => {
  const pid = await mkPost(`QA修订-${uniq()}`, 'rev-one');
  for (const [i, body] of [[2, 'rev-two'], [3, 'rev-three']]) {
    const up = await api('admin/posts', {
      method: 'POST', sid: adminSid,
      body: {id: pid, title: `QA修订-${uniq()}-v${i}`, tags: 'qa', summary: 'phase1回归', body, status: 'pub'},
    });
    assert.equal(up.json.ok, 1);
  }

  const list = await api(`posts/${pid}/revisions`, {sid: adminSid});
  assert.equal(list.res.status, 200);
  assert.ok(Array.isArray(list.json), '修订列表应为数组');
  assert.ok(list.json.length >= 3, `应至少 3 条修订，当前 ${list.json.length}`);
  for (const row of list.json) {
    assert.equal(typeof row.rev, 'number');
    assert.ok(row.ts > 0, '修订应带 Unix 秒时间戳');
    assert.ok(row.title !== undefined, '列表项应含 title');
  }

  const one = await api(`posts/${pid}/revisions/1`, {sid: adminSid});
  assert.equal(one.res.status, 200);
  assert.equal(one.json.body, 'rev-one', 'rev=1 快照应为初版正文');

  // 非作者/非 staff 无权看修订
  const other = await mkUser('qa_rev');
  const deny = await api(`posts/${pid}/revisions`, {sid: other.sid});
  assert.equal(deny.res.status, 403, '非作者/非 staff 查看修订应 403');

  // 回滚到 rev1
  const rb = await api(`posts/${pid}/revisions/1/rollback`, {method: 'POST', sid: adminSid});
  assert.equal(rb.json.ok, 1);
  const after = await api(`posts/${pid}?nv=1`, {sid: adminSid});
  assert.equal(after.json.body, 'rev-one', '回滚后正文应还原为 rev-one');

  // 历史只增不改：回滚前快照被追加，条数变多
  const list2 = await api(`posts/${pid}/revisions`, {sid: adminSid});
  assert.ok(list2.json.length > list.json.length, '回滚应追加快照而非覆盖历史');
  const one1 = await api(`posts/${pid}/revisions/1`, {sid: adminSid});
  assert.equal(one1.json.body, 'rev-one', '旧快照内容不应被回滚改动');
});

// ============ T5：专栏 / 相关文章 / RSS ============
test('T5 专栏 CRUD + 相关文章 + /feed.xml RSS', {skip: adminSkip}, async () => {
  await ensureAdmin();
  // 专栏创建（boss=admin）
  const col = await api('admin/columns', {method: 'POST', sid: adminSid, body: {name: `QA专栏-${uniq()}`, intro: '回归专栏'}});
  assert.equal(col.json.ok, 1);
  const colId = col.json.id;
  const cols = await api('columns');
  assert.ok(Array.isArray(cols.json), 'GET /columns 应返回数组');
  assert.ok(cols.json.some(c => c.id === colId), '新建专栏应出现在列表');

  const pid = await mkPost(`QA专栏文-${uniq()}`, '专栏正文');
  await api('admin/posts', {
    method: 'POST', sid: adminSid,
    body: {id: pid, title: `QA专栏文-${uniq()}`, tags: 'qa,rel', summary: 's', body: 'b', status: 'pub', column_id: colId},
  });
  const cp = await api(`columns/${colId}/posts`);
  assert.equal(cp.res.status, 200);
  assert.ok(Array.isArray(cp.json.list));
  assert.ok(cp.json.list.some(p => p.id === pid), '专栏文章列表应含新文');
  assert.equal(typeof cp.json.total, 'number');

  // 相关文章（标签匹配，≤5 条）
  const pid2 = await mkPost(`QA相关-${uniq()}`);
  await api('admin/posts', {
    method: 'POST', sid: adminSid,
    body: {id: pid2, title: `QA相关-${uniq()}`, tags: 'qa,rel', summary: 's', body: 'b', status: 'pub'},
  });
  const rel = await api(`posts/${pid2}/related`);
  assert.equal(rel.res.status, 200);
  assert.ok(Array.isArray(rel.json), 'related 应返回数组');
  assert.ok(rel.json.length <= 5, '相关文章最多 5 条');

  // RSS 2.0（挂在 /feed.xml，非 /api 前缀）
  const feed = await fetch(`${BASE}/feed.xml`, {signal: AbortSignal.timeout(8000)});
  assert.equal(feed.status, 200);
  const xml = await feed.text();
  assert.ok(xml.includes('<rss'), 'RSS 应为 rss 2.0 文档');
  assert.ok(xml.includes('<channel>'), 'RSS 应含 channel');
  assert.ok(xml.includes('<item>'), 'RSS 应含 item');

  // 专栏清理
  await api(`admin/columns/${colId}`, {method: 'DELETE', sid: adminSid});
});

// ============ T6：通知 payload 契约 + 锚点 ============
test('T6 通知 payload 契约 {pid,title,by,body,anchor=c{cid}}', {skip: adminSkip}, async () => {
  const author = await mkUser('qa_au');
  // 用 author 自己发帖（staff 建文后改 uid 不可行，直接 admin 建文，通知收件人改为验证 payload 结构）
  const pid = await mkPost(`QA通知-${uniq()}`);
  const c = await mkUser('qa_cm');
  const post = await api(`posts/${pid}?nv=1`);
  const title = post.json.title;

  const r = await api(`posts/${pid}/comments`, {method: 'POST', sid: c.sid, body: {body: '通知契约校验评论'}});
  assert.equal(r.json.ok, 1);

  // 文章作者是 admin → 检查 admin 收到 comment 通知（uid 按名字取，不写死 1）
  const adminUid = await uidOf('admin');
  const rows = await notifyRows(adminUid);
  const hit = rows.filter(x => x.type === 'comment').map(x => {
    const p = typeof x.payload === 'string' ? JSON.parse(x.payload) : x.payload;
    return p;
  }).find(p => p.by === c.name && p.pid === pid);
  assert.ok(hit, '文章作者应收到 comment 通知');
  assert.equal(hit.pid, pid);
  assert.equal(hit.title, title, 'payload.title 应为文章标题');
  assert.equal(hit.by, c.name, 'payload.by 应为评论者用户名');
  assert.ok(hit.body, 'payload.body 应为评论摘要');
  assert.ok(/^c\d+$/.test(hit.anchor), `anchor 应为 c{cid}，当前 ${hit.anchor}`);

  // 回复 → 父评论作者收到 reply 通知（与 comment 不同收件人时）
  const [crow] = await db.execute('SELECT id FROM comments WHERE uid=? ORDER BY id DESC LIMIT 1', [c.uid]);
  const c2 = await mkUser('qa_rp');
  const rr = await api(`posts/${pid}/comments`, {method: 'POST', sid: c2.sid, body: {body: '回复通知校验', parent_id: crow[0].id}});
  assert.equal(rr.json.ok, 1);
  const rows2 = await notifyRows(c.uid);
  const reply = rows2.filter(x => x.type === 'reply').map(x => typeof x.payload === 'string' ? JSON.parse(x.payload) : x.payload)
    .find(p => p.by === c2.name && p.pid === pid);
  assert.ok(reply, '父评论作者应收到 reply 通知');
  assert.ok(/^c\d+$/.test(reply.anchor), 'reply 通知 anchor 同为 c{cid}');
});

// ============ T6：@提及扇出 ≤5 截断 ============
test('T6 @提及：6 人提及只扇出 5 人，响应 ignored=1，mention 通知带锚点', {skip: adminSkip}, async () => {
  const pid = await mkPost(`QA提及-${uniq()}`);
  const c = await mkUser('qa_at');
  const targets = [];
  for (let i = 0; i < 6; i++) targets.push(await mkUser(`qa_m${i}`));

  const bodyText = targets.map(t => `@${t.name}`).join(' ') + ' 大家看下';
  assert.ok(bodyText.length <= 1000);
  const r = await api(`posts/${pid}/comments`, {method: 'POST', sid: c.sid, body: {body: bodyText}});
  assert.equal(r.res.status, 200);
  assert.equal(r.json.ok, 1);
  assert.equal(r.json.ignored, 1, '6 个提及应截断为 5 并报 ignored=1');

  // mention 通知恰好 5 条、收件人各不相同、payload 带锚点
  let mentionRows = [];
  for (const t of targets) {
    const rows = await notifyRows(t.uid);
    for (const x of rows) {
      if (x.type === 'mention') {
        const p = typeof x.payload === 'string' ? JSON.parse(x.payload) : x.payload;
        mentionRows.push({uid: t.uid, p});
      }
    }
  }
  assert.equal(mentionRows.length, 5, `mention 通知应恰好 5 条，当前 ${mentionRows.length}`);
  const uidSet = new Set(mentionRows.map(x => x.uid));
  assert.equal(uidSet.size, 5, '5 条 mention 通知应分属 5 个不同用户');
  for (const {p} of mentionRows) {
    assert.equal(p.pid, pid);
    assert.ok(/^c\d+$/.test(p.anchor), 'mention 通知 anchor 应为 c{cid}');
    assert.equal(p.by, c.name);
  }

  // 排除自己：自己 @ 自己不产生 mention 通知
  const me = await mkUser('qa_self');
  const r2 = await api(`posts/${pid}/comments`, {method: 'POST', sid: me.sid, body: {body: `@${me.name} 自言自语`}});
  assert.equal(r2.json.ok, 1);
  assert.equal(r2.json.ignored, 0, '排除自己后无截断');
  const selfRows = (await notifyRows(me.uid)).filter(x => x.type === 'mention');
  assert.equal(selfRows.length, 0, '@自己不应给自己发 mention 通知');

  // 前端提及候选 ≤8
  const cand = await api(`users/mention?q=${encodeURIComponent('qa_m')}`, {sid: c.sid});
  assert.equal(cand.res.status, 200);
  assert.ok(Array.isArray(cand.json));
  assert.ok(cand.json.length <= 8, '提及候选最多 8 条');
  for (const row of cand.json) assert.ok(row.name, '候选应含 name');
});

// ============ T6：邮件偏好默认关 ============
test('T6 邮件偏好：默认 email_notify=0，POST 可开关', {skip: S}, async () => {
  const u = await mkUser('qa_pref');
  const g = await api('me/prefs', {sid: u.sid});
  assert.equal(g.res.status, 200);
  assert.equal(g.json.email_notify, 0, '邮件偏好默认应为关（0）');

  const on = await api('me/prefs', {method: 'POST', sid: u.sid, body: {email_notify: true}});
  assert.equal(on.json.ok, 1);
  assert.equal(on.json.email_notify, 1);
  const g2 = await api('me/prefs', {sid: u.sid});
  assert.equal(g2.json.email_notify, 1, '开启后 GET 应持久化为 1');

  const off = await api('me/prefs', {method: 'POST', sid: u.sid, body: {email_notify: false}});
  assert.equal(off.json.email_notify, 0);
});

// ============ T11：改密清其他会话（保留当前） ============
test('T11 POST /me/password：旧密码校验 + 清其他会话 + 当前会话保留', {skip: S}, async () => {
  await db.execute("DELETE FROM throttle WHERE k LIKE 'mepw:%'"); // lim(10/时) 跨轮累积误伤（reg:/rt:/meem: 同类先例），本用例连调 3 次该接口
  const u = await mkUser('qa_pw');
  // 第二个会话
  const lg2 = await api('login', {method: 'POST', body: {name: u.name, pw: u.pw}});
  const sid2 = sidFrom(lg2.res);
  assert.ok(sid2);

  const badOld = await api('me/password', {method: 'POST', sid: u.sid, body: {old: 'wrong_password_9', pw: 'qa_new_pass_12345'}});
  assert.equal(badOld.res.status, 400);
  assert.ok(badOld.json.err.includes('旧密码'));

  const shortPw = await api('me/password', {method: 'POST', sid: u.sid, body: {old: u.pw, pw: 'short'}});
  assert.equal(shortPw.res.status, 400, '新密码过短应 400');

  const ok = await api('me/password', {method: 'POST', sid: u.sid, body: {old: u.pw, pw: 'qa_new_pass_12345'}});
  assert.equal(ok.json.ok, 1);

  // 当前会话保留
  const me1 = await api('me', {sid: u.sid});
  assert.equal(me1.json.user.name, u.name, '改密后当前会话应保留');
  // 其他会话失效
  const me2 = await api('me', {sid: sid2});
  assert.equal(me2.json.user, null, '改密后其他会话应被清空');

  // 新密码可登录
  const lg = await api('login', {method: 'POST', body: {name: u.name, pw: 'qa_new_pass_12345'}});
  assert.equal(lg.res.status, 200);
  // 旧密码不可登录
  const lgOld = await api('login', {method: 'POST', body: {name: u.name, pw: u.pw}});
  assert.equal(lgOld.res.status, 401);
});

// ============ T11：改邮箱（验证后才替换） ============
test('T11 POST /me/email：验证通过才落库，验证前原邮箱不变', {skip: S}, async () => {
  await db.execute("DELETE FROM throttle WHERE k LIKE 'meem:%'"); // lim(5/时) 跨轮累积会误伤（reg:/rt: 同类先例），本用例连调 3 次该接口
  const u = await mkUser('qa_em');
  const newEmail = `new_${u.name}@qa.test`;
  const badPw = await api('me/email', {method: 'POST', sid: u.sid, body: {email: newEmail, pw: 'wrong_password_9'}});
  assert.equal(badPw.res.status, 400);
  assert.ok(badPw.json.err.includes('密码'));

  const same = await api('me/email', {method: 'POST', sid: u.sid, body: {email: u.email, pw: u.pw}});
  assert.equal(same.res.status, 400, '与当前邮箱相同应 400');

  const ok = await api('me/email', {method: 'POST', sid: u.sid, body: {email: newEmail, pw: u.pw}});
  assert.equal(ok.json.ok, 1);

  // 验证前：原邮箱仍在
  const [before] = await db.execute('SELECT email FROM users WHERE id=?', [u.uid]);
  assert.equal(before[0].email, u.email, '验证前不应替换邮箱');

  // 走一次性的 email 验证令牌（模拟邮件链接）
  const t = await seedToken(u.uid, 'email', 86400);
  const v = await fetch(`${BASE}/api/verify?t=${t}`, {redirect: 'manual', signal: AbortSignal.timeout(8000)});
  assert.equal(v.status, 302);
  assert.ok((v.headers.get('location') || '').includes('#/v/ok'), '邮箱变更验证应重定向 #/v/ok');

  const [after] = await db.execute('SELECT email,verified FROM users WHERE id=?', [u.uid]);
  assert.equal(after[0].email, newEmail, '验证通过后邮箱应替换为新地址');
  assert.equal(after[0].verified, 1);
});

// ============ T11：个人主页 + 资料 ============
test('T11 个人资料与主页：昵称/签名 + GET /u/:name 结构', {skip: S}, async () => {
  const u = await mkUser('qa_prof');
  const p = await api('me/profile', {method: 'POST', sid: u.sid, body: {nickname: '回归昵称', sign: '回归签名'}});
  assert.equal(p.json.ok, 1);
  assert.equal(p.json.nickname, '回归昵称');

  const page = await api(`u/${u.name}`);
  assert.equal(page.res.status, 200);
  assert.equal(page.json.user.name, u.name);
  assert.equal(page.json.user.nickname, '回归昵称');
  assert.equal(page.json.user.sign, '回归签名');
  assert.ok(page.json.posts && typeof page.json.posts.total === 'number', 'posts 应含 total');
  assert.ok(Array.isArray(page.json.posts.list));
  assert.ok(page.json.comments && typeof page.json.comments.total === 'number');
  assert.ok(page.json.favs && typeof page.json.favs.total === 'number');

  // 不存在的用户 404
  const no = await api('u/__no_such_user__');
  assert.equal(no.res.status, 404);

  // GET /me 扩展字段（nickname/avatar/sign）
  const me = await api('me', {sid: u.sid});
  assert.equal(me.json.user.nickname, '回归昵称');
  assert.ok('avatar' in me.json.user);
  assert.ok('sign' in me.json.user);
});

// ============ T3 不回归：mute 拦截 ============
test('T3 mute 不回归：禁言中评论 403 含到期/永久文案', {skip: adminSkip}, async () => {
  const pid = await mkPost(`QA禁言-${uniq()}`);
  const u = await mkUser('qa_mu');
  const mu = await api(`admin/users/${u.uid}/mute`, {method: 'POST', sid: adminSid, body: {days: 1, reason: 'phase1禁言'}});
  assert.equal(mu.json.ok, 1);
  const c = await api(`posts/${pid}/comments`, {method: 'POST', sid: u.sid, body: {body: '禁言中评论'}});
  assert.equal(c.res.status, 403);
  assert.ok(c.json.err.includes('禁言中'), '应返回禁言提示');
  await api(`admin/users/${u.uid}/unmute`, {method: 'POST', sid: adminSid});
  const c2 = await api(`posts/${pid}/comments`, {method: 'POST', sid: u.sid, body: {body: '解禁后评论'}});
  assert.equal(c2.json.ok, 1, '解除禁言后应恢复评论');
});

// ============ T2 不回归：read-all 全量已读 ============
test('T2 read-all 不回归：全部已读后 unread=0', {skip: S}, async () => {
  const u = await mkUser('qa_rd');
  await db.execute('INSERT INTO notifies(uid,type,payload,ts) VALUES(?,?,?,?)',
    [u.uid, 'system', JSON.stringify({title: 'phase1通知', by: '回归测试'}), now()]);
  await db.execute('INSERT INTO notifies(uid,type,payload,ts) VALUES(?,?,?,?)',
    [u.uid, 'system', JSON.stringify({title: 'phase1通知2', by: '回归测试'}), now()]);
  const before = await api('notify/unread', {sid: u.sid});
  assert.ok(before.json.n >= 2, '应有 ≥2 条未读');
  const all = await api('notify/read-all', {method: 'POST', sid: u.sid});
  assert.equal(all.json.ok, 1);
  const after = await api('notify/unread', {sid: u.sid});
  assert.equal(after.json.n, 0, 'read-all 后 unread 应为 0');
  // 单条 read 仍可用（幂等）
  const rows = await notifyRows(u.uid);
  const one = await api('notify/read', {method: 'POST', sid: u.sid, body: {id: rows[0].id}});
  assert.equal(one.json.ok, 1);
});

// 收尾：释放 DB 连接
test('teardown', {skip: S}, async () => {
  if (db) await db.end();
});
