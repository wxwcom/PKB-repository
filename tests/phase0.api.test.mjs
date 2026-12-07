// tests/phase0.api.test.mjs
// Phase 0 完整 API 回归（T2 链路 + T3 治理端到端）
//
// 执行前提（本机当前不满足，用例会自动 skip 并提示）：
//   1. 启动 MySQL 8：docker compose up -d（或本地 MySQL 8，建库 techshare，账号与 .env 对齐）
//   2. cp .env.example .env 并确认 DB_* ；建议设置 ADMIN_PASSWORD=...（治理/敏感词/附件用例需要，
//      否则这些用例 skip；未设置时站长密码为首次启动打印的随机值）
//   3. npm install && npm start          （服务监听 BASE_URL，默认 http://localhost:8080）
//   4. node --test tests/phase0.api.test.mjs
// 可选环境变量：BASE_URL / DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME / ADMIN_PASSWORD
//
// 覆盖流程：注册→（DB 预置一次性令牌模拟控制台取 token）→verify→login→发评论→敏感词（reject/pending）
//          →mute/ban 拦截→read-all 全部已读→reset 一次性→附件删除（点号保留/穿越拒绝）。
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
  skipReason = '本地服务不可达，需 MySQL 8 + npm start 后执行：node --test tests/phase0.api.test.mjs';
}
if (!skipReason) {
  try {
    db = await mysql.createConnection(DBCFG);
  } catch (e) {
    skipReason = `MySQL 不可达（需 MySQL 8 / docker compose up -d 并保证 .env 的 DB_* 正确）：${e.message}`;
  }
}
const adminSkip = skipReason ? skipReason : (ADMIN_PW ? false : '需设置 ADMIN_PASSWORD 环境变量（治理/敏感词/附件用例）');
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
  // 一次性令牌仅存哈希，无法逆推；测试用已知明文预置等价令牌（模拟控制台/邮件链接）
  const t = crypto.randomBytes(32).toString('hex');
  await db.execute('INSERT INTO tokens(h,uid,kind,exp) VALUES(?,?,?,?)', [sha256(t), uid, kind, now() + ttl]);
  return t;
}
async function uidOf(name) {
  const [rows] = await db.execute('SELECT id FROM users WHERE name=?', [name]);
  return rows[0].id;
}

// 共享夹具（由各用例按需初始化）
let user = {name: `qa_${uniq()}`, email: '', pw: 'qa_pass_12345', sid: null, uid: 0};
user.email = `${user.name}@qa.test`;
let adminSid = null, postId = 0;

async function ensureUser() {
  if (user.sid) return;
  const r = await api('register', {method: 'POST', body: {name: user.name, email: user.email, pw: user.pw}});
  assert.equal(r.res.status, 200);
  assert.equal(r.json.ok, 1);
  user.uid = await uidOf(user.name);
  const t = await seedToken(user.uid, 'verify');
  const v = await fetch(`${BASE}/api/verify?t=${t}`, {redirect: 'manual', signal: AbortSignal.timeout(8000)});
  assert.equal(v.status, 302);
  assert.ok((v.headers.get('location') || '').includes('#/v/ok'), 'verify 成功应重定向 #/v/ok');
  const lg = await api('login', {method: 'POST', body: {name: user.name, pw: user.pw}});
  assert.equal(lg.res.status, 200);
  assert.equal(lg.json.user.name, user.name);
  user.sid = sidFrom(lg.res);
  assert.ok(user.sid, '登录应下发 sid 会话');
}
async function ensureAdmin() {
  if (adminSid) return;
  const lg = await api('login', {method: 'POST', body: {name: 'admin', pw: ADMIN_PW}});
  assert.equal(lg.res.status, 200);
  adminSid = sidFrom(lg.res);
}
async function ensurePost() {
  if (postId) return;
  await ensureAdmin();
  const c = await api('admin/posts', {
    method: 'POST', sid: adminSid,
    body: {title: `QA回归文章-${uniq()}`, tags: 'qa', summary: 'phase0回归', body: 'phase0 api回归正文', status: 'pub'},
  });
  assert.equal(c.json.ok, 1);
  postId = c.json.id;
}
async function notifyRows(uid) {
  const [rows] = await db.execute('SELECT id,type,payload,rd FROM notifies WHERE uid=? ORDER BY id', [uid]);
  return rows;
}

// ============ T2：注册→验证→登录 ============
test('T2 注册→验证→登录 全链路', {skip: S}, async () => {
  await ensureUser();
  const me = await api('me', {sid: user.sid});
  assert.equal(me.json.user.name, user.name);
  // 未验证不能登录（另一账号走验证前态）
  const n2 = `qa_${uniq()}`;
  const r2 = await api('register', {method: 'POST', body: {name: n2, email: `${n2}@qa.test`, pw: 'qa_pass_12345'}});
  assert.equal(r2.json.ok, 1);
  const lg2 = await api('login', {method: 'POST', body: {name: n2, pw: 'qa_pass_12345'}});
  assert.equal(lg2.res.status, 403);
  assert.equal(lg2.json.verify, true);
});

// ============ T2-Bug-B：notify 列表稳定性 ============
test('T2-Bug-B GET /api/notify 对已解析 payload 不再二次 JSON.parse', {skip: S}, async () => {
  await ensureUser();
  await db.execute('INSERT INTO notifies(uid,type,payload,ts) VALUES(?,?,?,?)',
    [user.uid, 'system', JSON.stringify({title: 'QA通知B', by: '回归测试'}), now()]);
  const r = await api('notify', {sid: user.sid});
  assert.equal(r.res.status, 200, '有通知时 GET /api/notify 不应 500');
  assert.ok(Array.isArray(r.json) && r.json.length >= 1);
  const hit = r.json.find(x => x.payload && x.payload.title === 'QA通知B');
  assert.ok(hit, '应能读到预置通知');
  assert.equal(typeof hit.payload, 'object', 'payload 应为对象（而非被二次 parse 前的字符串/异常）');
});

// ============ T2：read-all 全部已读 + 单条 read ============
test('T2 read-all 全量已读（unread=0），单条 read 不受影响', {skip: S}, async () => {
  await ensureUser();
  const before = await api('notify/unread', {sid: user.sid});
  assert.ok(before.json.n >= 1, '应有未读通知');
  const rows = await notifyRows(user.uid);
  const one = rows.find(r => !r.rd) || rows[0];
  const rd = await api('notify/read', {method: 'POST', sid: user.sid, body: {id: one.id}});
  assert.equal(rd.json.ok, 1, '单条 read 接口应完好');
  const all = await api('notify/read-all', {method: 'POST', sid: user.sid});
  assert.equal(all.json.ok, 1);
  const after = await api('notify/unread', {sid: user.sid});
  assert.equal(after.json.n, 0, '全部已读后 unread 应为 0');
});

// ============ T3：敏感词两态处置 ============
test('T3 敏感词 filterText：sw_action=reject→400，pending→status=pending', {skip: adminSkip}, async () => {
  await ensureUser(); await ensureAdmin(); await ensurePost();
  const word = `qa_bad_${uniq()}`;
  const add = await api('admin/words', {method: 'POST', sid: adminSid, body: {word}});
  assert.equal(add.json.ok, 1);
  const words = await api('admin/words', {sid: adminSid});
  const wrow = words.json.find(w => w.word === word);

  // 先取得信任态：干净评论 → 审核通过 → 后续评论默认 ok
  const c0 = await api(`posts/${postId}/comments`, {method: 'POST', sid: user.sid, body: {body: '干净评论用于建立信任'}}); // eslint-disable-line
  assert.equal(c0.json.ok, 1);
  const [c0row] = await db.execute('SELECT id FROM comments WHERE uid=? ORDER BY id DESC LIMIT 1', [user.uid]);
  const ap = await api(`admin/comments/${c0row[0].id}`, {method: 'POST', sid: adminSid, body: {status: 'ok'}});
  assert.equal(ap.json.ok, 1);
  const c1 = await api(`posts/${postId}/comments`, {method: 'POST', sid: user.sid, body: {body: '信任用户干净评论'}});
  assert.equal(c1.json.pending, false, '信任用户干净评论应直接可见');

  // reject 态
  await api('admin/site', {method: 'POST', sid: adminSid, body: {sw_action: 'reject'}});
  const rej = await api(`posts/${postId}/comments`, {method: 'POST', sid: user.sid, body: {body: `内容含${word}违禁`}});
  assert.equal(rej.res.status, 400);
  assert.ok(rej.json.err.includes('违禁词'));

  // pending 态（信任用户也强制待审）
  await api('admin/site', {method: 'POST', sid: adminSid, body: {sw_action: 'pending'}});
  const pen = await api(`posts/${postId}/comments`, {method: 'POST', sid: user.sid, body: {body: `再次命中${word}`}});
  assert.equal(pen.res.status, 200);
  assert.equal(pen.json.pending, true);
  const [prow] = await db.execute('SELECT status FROM comments WHERE uid=? ORDER BY id DESC LIMIT 1', [user.uid]);
  assert.equal(prow[0].status, 'pending', 'sw_action=pending 命中敏感词应转待审');

  // 大小写不敏感
  const ci = await api(`posts/${postId}/comments`, {method: 'POST', sid: user.sid, body: {body: `大写命中 ${word.toUpperCase()}`}}); // eslint-disable-line
  assert.equal(ci.res.status, 200);
  assert.equal(ci.json.pending, true, '敏感词匹配应大小写不敏感');

  // 清理
  await api('admin/site', {method: 'POST', sid: adminSid, body: {sw_action: 'reject'}});
  if (wrow) await api(`admin/words/${wrow.id}`, {method: 'DELETE', sid: adminSid});
});

// ============ T3：禁言拦截 ============
test('T3 guard 禁言拦截：1 天档 + 永久档，文案含到期/永久', {skip: adminSkip}, async () => {
  await ensureUser(); await ensureAdmin(); await ensurePost();
  const mu = await api(`admin/users/${user.uid}/mute`, {method: 'POST', sid: adminSid, body: {days: 1, reason: 'QA禁言1天'}});
  assert.equal(mu.json.ok, 1);
  assert.ok(mu.json.until > now(), '1 天档 until 应为未来时间戳');
  const c1 = await api(`posts/${postId}/comments`, {method: 'POST', sid: user.sid, body: {body: '禁言中评论'}}); // eslint-disable-line
  assert.equal(c1.res.status, 403);
  assert.ok(c1.json.err.includes('禁言中'), '应返回禁言提示');
  assert.ok(/\d{4}-\d{2}-\d{2}/.test(c1.json.err) || c1.json.err.includes('永久'), '文案应含到期时间或永久');

  const um = await api(`admin/users/${user.uid}/unmute`, {method: 'POST', sid: adminSid});
  assert.equal(um.json.ok, 1);
  const mu2 = await api(`admin/users/${user.uid}/mute`, {method: 'POST', sid: adminSid, body: {days: -1, reason: 'QA永久禁言'}});
  assert.equal(mu2.json.until, -1, '-1 应为永久');
  const c2 = await api(`posts/${postId}/comments`, {method: 'POST', sid: user.sid, body: {body: '永久禁言评论'}});
  assert.equal(c2.res.status, 403);
  assert.ok(c2.json.err.includes('永久'), '永久禁言文案应含「永久」');
  await api(`admin/users/${user.uid}/unmute`, {method: 'POST', sid: adminSid});

  // days 白名单 + 拒绝处置 admin
  const bad1 = await api(`admin/users/${user.uid}/mute`, {method: 'POST', sid: adminSid, body: {days: 2, reason: 'x'}});
  assert.equal(bad1.res.status, 400);
  assert.ok(bad1.json.err.includes('1/7/30/-1'));
  const adminUid = await uidOf('admin');
  const bad2 = await api(`admin/users/${adminUid}/mute`, {method: 'POST', sid: adminSid, body: {days: 1, reason: 'x'}});
  assert.equal(bad2.res.status, 404, '不可处置 admin');

  // 禁言站内信（payload 为 JSON 列，驱动可能已解析为对象）
  const rows = await notifyRows(user.uid);
  assert.ok(rows.some(r => (typeof r.payload === 'string' ? r.payload : JSON.stringify(r.payload)).includes('你已被禁言')), '禁言应发站内信');
});

// ============ T3：封禁拦截登录 ============
test('T3 封禁：登录 403 含原因，解封后恢复；ban 站内信', {skip: adminSkip}, async () => {
  await ensureUser(); await ensureAdmin();
  const bn = await api(`admin/users/${user.uid}/ban`, {method: 'POST', sid: adminSid, body: {reason: 'QA封禁验证'}});
  assert.equal(bn.json.ok, 1);
  const lg = await api('login', {method: 'POST', body: {name: user.name, pw: user.pw}});
  assert.equal(lg.res.status, 403);
  assert.ok(lg.json.err.includes('账号已被封禁'));
  assert.ok(lg.json.err.includes('QA封禁验证'), '登录拦截文案应含原因');
  // 被封禁即踢下线：旧会话失效
  const me = await api('me', {sid: user.sid});
  assert.equal(me.json.user, null, '封禁应清空会话');
  const rows = await notifyRows(user.uid);
  assert.ok(rows.some(r => (typeof r.payload === 'string' ? r.payload : JSON.stringify(r.payload)).includes('你的账号已被封禁')), '封禁应发站内信');
  const ub = await api(`admin/users/${user.uid}/unban`, {method: 'POST', sid: adminSid});
  assert.equal(ub.json.ok, 1);
  const lg2 = await api('login', {method: 'POST', body: {name: user.name, pw: user.pw}});
  assert.equal(lg2.res.status, 200);
  user.sid = sidFrom(lg2.res);
});

// ============ T3：附件删除 ============
test('T3 附件删除：点号文件名可删，../x 与 a/b 类名拒绝', {skip: adminSkip}, async () => {
  await ensureAdmin();
  const up = await fetch(`${BASE}/api/admin/upload?name=${encodeURIComponent('a.png')}`, {
    method: 'POST',
    headers: {cookie: `sid=${adminSid}`, 'content-type': 'application/octet-stream'},
    body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  });
  assert.equal(up.status, 200);
  const {url} = await up.json();
  const fname = decodeURIComponent(url.replace('/uploads/', ''));
  assert.ok(fname.endsWith('_a.png'), '上传端应保留点号');

  const del = await api(`admin/uploads/${encodeURIComponent(fname)}`, {method: 'DELETE', sid: adminSid});
  assert.equal(del.json.ok, 1, `点号文件名 ${fname} 应可命中真实文件并删除`);

  // 多点号名
  const up2 = await fetch(`${BASE}/api/admin/upload?name=${encodeURIComponent('my.photo.v2.png')}`, {
    method: 'POST',
    headers: {cookie: `sid=${adminSid}`, 'content-type': 'application/octet-stream'},
    body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  });
  const {url: u2} = await up2.json();
  const f2 = decodeURIComponent(u2.replace('/uploads/', ''));
  const del2 = await api(`admin/uploads/${encodeURIComponent(f2)}`, {method: 'DELETE', sid: adminSid});
  assert.equal(del2.json.ok, 1, `多点号文件名 ${f2} 应可删除`);

  // 路径穿越拒绝
  const d1 = await api('admin/uploads/..%2Fx', {method: 'DELETE', sid: adminSid});
  assert.equal(d1.res.status, 400);
  assert.ok((d1.json && d1.json.err || '').includes('非法文件名'));
  const d2 = await api('admin/uploads/a%2Fb', {method: 'DELETE', sid: adminSid});
  assert.equal(d2.res.status, 400);
});

// ============ T2：reset 一次性语义 ============
test('T2 reset 一次性：改密+清会话+重放/过期 400，verified=1 语义保留', {skip: S}, async () => {
  await ensureUser();
  await db.execute("DELETE FROM throttle WHERE k LIKE 'rt:%'"); // lim(10/时) 跨轮累积会误伤过期 token 用例，套件既有先例（reg:）
  const npw = 'qa_new_pass_12345';
  const t = await seedToken(user.uid, 'reset', 1800);
  const r1 = await api('reset', {method: 'POST', body: {token: t, pw: npw}});
  assert.equal(r1.json.ok, 1);
  // 重放拒绝
  const r2 = await api('reset', {method: 'POST', body: {token: t, pw: npw}});
  assert.equal(r2.res.status, 400);
  assert.ok(r2.json.err.includes('链接无效或已过期'));
  // 旧会话全部失效
  const me = await api('me', {sid: user.sid});
  assert.equal(me.json.user, null, 'reset 后旧会话应失效');
  // 新密码可登录
  const lg = await api('login', {method: 'POST', body: {name: user.name, pw: npw}});
  assert.equal(lg.res.status, 200);
  user.sid = sidFrom(lg.res);
  user.pw = npw;
  // 过期 token
  const expT = await seedToken(user.uid, 'reset', -60);
  const r3 = await api('reset', {method: 'POST', body: {token: expT, pw: 'qa_other_pass12'}});
  assert.equal(r3.res.status, 400, '过期 token 应 400');
  // reset→verified=1 语义保留（arch §7-14）：未验证用户走 reset 后 verified=1
  const n3 = `qa_${uniq()}`;
  await api('register', {method: 'POST', body: {name: n3, email: `${n3}@qa.test`, pw: 'qa_pass_12345'}});
  const u3 = await uidOf(n3);
  const [v0] = await db.execute('SELECT verified FROM users WHERE id=?', [u3]);
  assert.equal(v0[0].verified, 0);
  const t3 = await seedToken(u3, 'reset');
  const rr = await api('reset', {method: 'POST', body: {token: t3, pw: 'qa_pass_67890'}});
  assert.equal(rr.json.ok, 1);
  const [v1] = await db.execute('SELECT verified FROM users WHERE id=?', [u3]);
  assert.equal(v1[0].verified, 1, 'reset 成功应置 verified=1（刻意保留的历史语义）');
});

// 收尾：释放 DB 连接
test('teardown', {skip: S}, async () => {
  if (db) await db.end();
});
