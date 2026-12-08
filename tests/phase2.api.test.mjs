// tests/phase2.api.test.mjs
// Phase 2 收尾批 API 回归（T7 后台闭环 · T8 SEO/品牌 · T12 留言板/点赞感谢）
//
// 执行前提（与 phase0/phase1 相同，无服务时自动 skip）：
//   MySQL 8 + npm start + node --test tests/phase2.api.test.mjs
// 可选：BASE_URL / DB_* / ADMIN_PASSWORD（治理/审核用例需要，未设则 skip）
//
// 覆盖：留言板发/审/回复/可见性 · 点赞/感谢切换 · 关于我/友链读写 · sitemap/feed 可解析 · 品牌 SITE 数据源。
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

let db = null;
let skipReason = '';
try {
  const r = await fetch(`${BASE}/api/me`, {signal: AbortSignal.timeout(3000)});
  if (!r.ok) skipReason = '本地服务响应异常，请先 npm start';
} catch {
  skipReason = '本地服务不可达，需 MySQL 8 + npm start 后执行：node --test tests/phase2.api.test.mjs';
}
if (!skipReason) {
  try {
    db = await mysql.createConnection(DBCFG);
  } catch (e) {
    skipReason = `MySQL 不可达：${e.message}`;
  }
}
const adminSkip = skipReason ? skipReason : (ADMIN_PW ? false : '需设置 ADMIN_PASSWORD 环境变量（审核/配置用例）');
const S = skipReason || false;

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
  try { json = JSON.parse(text); } catch { /* XML/HTML */ }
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
async function mkUser(tag = 'qa') {
  const name = `${tag}_${uniq()}`.slice(0, 20);
  const email = `${name}@qa.test`;
  const pw = 'qa_pass_12345';
  await db.execute("DELETE FROM throttle WHERE k LIKE 'reg:%'");
  const r = await api('register', {method: 'POST', body: {name, email, pw}});
  assert.equal(r.res.status, 200);
  const uid = await uidOf(name);
  const t = await seedToken(uid, 'verify');
  const v = await fetch(`${BASE}/api/verify?t=${t}`, {redirect: 'manual', signal: AbortSignal.timeout(8000)});
  assert.ok((v.headers.get('location') || '').includes('#/v/ok'));
  const lg = await api('login', {method: 'POST', body: {name, pw}});
  return {name, email, pw, sid: sidFrom(lg.res), uid};
}
let adminSid = null;
async function ensureAdmin() {
  if (adminSid) return;
  const lg = await api('login', {method: 'POST', body: {name: 'admin', pw: ADMIN_PW}});
  assert.equal(lg.res.status, 200);
  adminSid = sidFrom(lg.res);
}

// ============ T12：留言板发/审/回复/可见性 ============
test('T12 留言板：先审后发、pending 仅本人可见、审核通过公开、站长回复', {skip: adminSkip}, async () => {
  const u = await mkUser('qa_b1');
  const other = await mkUser('qa_b2');
  const r = await api('messages', {method: 'POST', sid: u.sid, body: {body: 'QA 留言内容 ' + uniq()}});
  assert.equal(r.res.status, 200);
  assert.equal(r.json.ok, 1);
  assert.equal(r.json.pending, true, '普通用户留言应转待审（先审后发）');
  const mid = r.json.id;

  // pending：本人可见（带审核中状态）、他人不可见
  const mine = await api('messages', {sid: u.sid});
  assert.ok(mine.json.list.some(m => m.id === mid), '本人应能看到自己的待审留言');
  const mineHit = mine.json.list.find(m => m.id === mid);
  assert.equal(mineHit.status, 'pending');
  const theirs = await api('messages', {sid: other.sid});
  assert.ok(!theirs.json.list.some(m => m.id === mid), '他人不应看到待审留言');
  const anon = await api('messages');
  assert.ok(!anon.json.list.some(m => m.id === mid), '未登录不应看到待审留言');

  // staff 审核通过 → 公开
  await ensureAdmin();
  const ap = await api(`admin/messages/${mid}`, {method: 'POST', sid: adminSid, body: {status: 'ok'}});
  assert.equal(ap.json.ok, 1);
  const pub = await api('messages');
  assert.ok(pub.json.list.some(m => m.id === mid), '通过后应对所有人可见');

  // 站长回复
  const rp = await api(`admin/messages/${mid}/reply`, {method: 'POST', sid: adminSid, body: {body: 'QA 站长回复'}});
  assert.equal(rp.json.ok, 1);
  const after = await api('messages');
  const hit = after.json.list.find(m => m.id === mid);
  assert.equal(hit.reply_body, 'QA 站长回复', '留言应带站长回复');
  assert.ok(hit.reply_ts > 0);

  // rejected：本人仍可见（带已拒绝），他人不可见
  const r2 = await api('messages', {method: 'POST', sid: u.sid, body: {body: 'QA 将被拒绝 ' + uniq()}});
  const mid2 = r2.json.id;
  await api(`admin/messages/${mid2}`, {method: 'POST', sid: adminSid, body: {status: 'rejected'}});
  const mine2 = await api('messages', {sid: u.sid});
  const hit2 = mine2.json.list.find(m => m.id === mid2);
  assert.ok(hit2, '本人应能看到自己被拒的留言');
  assert.equal(hit2.status, 'rejected');
  const theirs2 = await api('messages', {sid: other.sid});
  assert.ok(!theirs2.json.list.some(m => m.id === mid2), '被拒留言对他人不可见');

  // 空内容 400
  const empty = await api('messages', {method: 'POST', sid: u.sid, body: {body: '  '}});
  assert.equal(empty.res.status, 400);
  // 未登录 401/403
  const noAuth = await api('messages', {method: 'POST', body: {body: 'x'}});
  assert.ok(noAuth.res.status === 401 || noAuth.res.status === 403);
});

// ============ T12：评论点赞/感谢切换 ============
test('T12 评论点赞/感谢：切换式（再点取消），响应 {ok:1,n}', {skip: adminSkip}, async () => {
  await ensureAdmin();
  const c = await api('admin/posts', {
    method: 'POST', sid: adminSid,
    body: {title: `QA点赞-${uniq()}`, tags: 'qa', summary: 's', body: 'b', status: 'pub'},
  });
  const pid = c.json.id;
  const u = await mkUser('qa_lk');
  const cm = await api(`posts/${pid}/comments`, {method: 'POST', sid: u.sid, body: {body: '待点赞评论'}});
  assert.equal(cm.json.ok, 1);
  const [row] = await db.execute('SELECT id FROM comments WHERE uid=? ORDER BY id DESC LIMIT 1', [u.uid]);
  const cid = row[0].id;

  const l1 = await api(`comments/${cid}/like`, {method: 'POST', sid: u.sid});
  assert.equal(l1.json.ok, 1);
  assert.equal(l1.json.n, 1, '首次点赞 n=1');
  const l2 = await api(`comments/${cid}/like`, {method: 'POST', sid: u.sid});
  assert.equal(l2.json.n, 0, '再点取消 n=0');
  const l3 = await api(`comments/${cid}/like`, {method: 'POST', sid: u.sid});
  assert.equal(l3.json.n, 1, '再点恢复 n=1');

  const t1 = await api(`comments/${cid}/thanks`, {method: 'POST', sid: u.sid});
  assert.equal(t1.json.n, 1, '感谢 n=1');
  const t2 = await api(`comments/${cid}/thanks`, {method: 'POST', sid: u.sid});
  assert.equal(t2.json.n, 0, '再点取消');

  // 落库校验：comments 计数列同步
  const [crow] = await db.execute('SELECT likes,thanks FROM comments WHERE id=?', [cid]);
  assert.equal(crow[0].likes, 1);
  assert.equal(crow[0].thanks, 0);

  // 文章详情带 liked/thanked 状态
  const d = await api(`posts/${pid}?nv=1`, {sid: u.sid});
  const hit = d.json.comments.find(x => x.id === cid);
  assert.equal(hit.liked, true);
  assert.equal(hit.thanked, false);
});

// ============ T7/T8：关于我 + 友链读写 ============
test('T7 关于我/友链：boss 写入、公开读取', {skip: adminSkip}, async () => {
  await ensureAdmin();
  const mdText = '## QA 关于我\n\n这是回归用介绍 ' + uniq();
  const sv = await api('admin/about', {method: 'POST', sid: adminSid, body: {md: mdText}});
  assert.equal(sv.json.ok, 1);
  const pub = await api('about');
  assert.ok(pub.json.md.includes('QA 关于我'), '公开 about 应返回 Markdown 原文');

  // 友链：新建 → 列表 → 更新 → 删除
  const name = 'QA友链-' + uniq();
  const cr = await api('admin/links', {method: 'POST', sid: adminSid, body: {name, url: 'https://example.test', intro: '回归', sort: 3}});
  assert.equal(cr.json.ok, 1);
  const lid = cr.json.id;
  const list = await api('links');
  const hit = list.json.find(x => x.id === lid);
  assert.ok(hit, '公开友链列表应含新链');
  assert.equal(hit.name, name);
  assert.equal(hit.url, 'https://example.test');

  const up = await api('admin/links', {method: 'POST', sid: adminSid, body: {id: lid, name: name + '-改', url: 'https://example.test/2', intro: '改', sort: 1}});
  assert.equal(up.json.ok, 1);
  const list2 = await api('links');
  const hit2 = list2.json.find(x => x.id === lid);
  assert.equal(hit2.name, name + '-改', 'POST 带 id 应为更新');

  const del = await api(`admin/links/${lid}`, {method: 'DELETE', sid: adminSid});
  assert.equal(del.json.ok, 1);
  const list3 = await api('links');
  assert.ok(!list3.json.some(x => x.id === lid), '删除后不应再出现');

  // 非 boss 403
  const u = await mkUser('qa_nb');
  const deny = await api('admin/links', {method: 'POST', sid: u.sid, body: {name: 'x', url: 'https://x.test'}});
  assert.ok(deny.res.status === 403 || deny.res.status === 401);
});

// ============ T8：sitemap / feed 可解析 ============
test('T8 sitemap.xml / feed.xml 可解析且含文章', {skip: adminSkip}, async () => {
  await ensureAdmin();
  const title = 'QA站点地图-' + uniq();
  const c = await api('admin/posts', {
    method: 'POST', sid: adminSid,
    body: {title, tags: 'qa', summary: 's', body: 'b', status: 'pub'},
  });
  assert.equal(c.json.ok, 1);
  const pid = c.json.id;

  const feed = await fetch(`${BASE}/feed.xml`, {signal: AbortSignal.timeout(8000)});
  assert.equal(feed.status, 200);
  const fxml = await feed.text();
  assert.ok(fxml.includes('<rss'), 'feed 应为 RSS 文档');
  assert.ok(fxml.includes('<channel>'));
  assert.ok(fxml.includes(`post-${pid}`) || fxml.includes(`#/p/${pid}`), 'feed 应含新文章');

  const sm = await fetch(`${BASE}/sitemap.xml`, {signal: AbortSignal.timeout(8000)});
  assert.equal(sm.status, 200);
  const sxml = await sm.text();
  assert.ok(sxml.includes('<urlset'), 'sitemap 应为 urlset 文档');
  assert.ok(sxml.includes(`/#/p/${pid}`), 'sitemap 应含文章 URL');
  assert.ok(sxml.includes('/#/about'), 'sitemap 应含固定页 /#/about');
  assert.ok(sxml.includes('/#/board'), 'sitemap 应含固定页 /#/board');
});

// ============ T8：品牌 SITE.name 数据源 ============
test('T8 品牌：GET /api/site 提供 name/foot/links 数据源（全站渲染唯一来源）', {skip: adminSkip}, async () => {
  await ensureAdmin();
  const nm = 'QA品牌站-' + uniq();
  await api('admin/site', {method: 'POST', sid: adminSid, body: {site_name: nm, site_foot: 'QA 页脚', site_desc: 'QA 描述'}});
  const s = await api('site');
  assert.equal(s.json.name, nm, 'SITE.name 应为站点设置值（前端顶栏/标题/页脚统一消费）');
  assert.equal(s.json.foot, 'QA 页脚');
  assert.equal(s.json.desc, 'QA 描述');
  // 还原为空默认（不影响其他用例）
  await api('admin/site', {method: 'POST', sid: adminSid, body: {site_name: '', site_foot: '', site_desc: ''}});
});

// 收尾
// ============ ② 我的主页自定义：保存→公开读取回环 ============
test('② 我的主页：/me/homepage 保存→/u/:name 公开读取；链接白名单 + 自有域隔离', {skip: S}, async () => {
  const u = await mkUser('qa_hp');
  const sv = await api('me/homepage', {method: 'POST', sid: u.sid, body: {
    bio: '## 你好\n这是简介', banner: '', skills: 'Node,MySQL',
    links: [{t: 'GitHub', u: 'https://github.com/x'}, {t: 'bad', u: 'javascript:alert(1)'}],
  }});
  assert.equal(sv.json.ok, 1);
  assert.equal(sv.json.links.length, 1, '非法协议链接应被过滤');
  const pub = await api('u/' + u.name);
  assert.equal(pub.json.user.bio, '## 你好\n这是简介');
  assert.equal(pub.json.user.skills, 'Node,MySQL');
  assert.equal(pub.json.user.links.length, 1);
  assert.equal(pub.json.user.links[0].u, 'https://github.com/x');
  // 自有域隔离：他人保存不影响本主页
  const u2 = await mkUser('qa_hp2');
  const sv2 = await api('me/homepage', {method: 'POST', sid: u2.sid, body: {bio: 'B2', banner: '', skills: '', links: []}});
  assert.equal(sv2.json.ok, 1);
  const again = await api('u/' + u.name);
  assert.equal(again.json.user.bio, '## 你好\n这是简介', '他人保存不应影响本主页');
  // 横幅仅接受站内 /uploads/
  const badBn = await api('me/homepage', {method: 'POST', sid: u.sid, body: {bio: '', banner: 'https://evil.example/x.png', skills: '', links: []}});
  assert.equal(badBn.res.status, 400, '非站内横幅应 400');
});

// ============ ④ 专栏：新建→GET /api/columns 可查询（含文章数） ============
test('④ 专栏：boss 新建后 /api/columns 立即可见（n 计数），删除后消失', {skip: adminSkip}, async () => {
  await ensureAdmin();
  const nm = 'col_' + uniq();
  const cr = await api('admin/columns', {method: 'POST', sid: adminSid, body: {name: nm, intro: '测试专栏', sort: 0}});
  assert.equal(cr.json.ok, 1);
  const list = await api('columns');
  const hit = (list.json || []).find(c => c.name === nm);
  assert.ok(hit, '新建专栏应出现在 GET /api/columns');
  assert.equal(hit.n, 0, '新专栏应带 0 篇计数');
  const del = await api('admin/columns/' + hit.id, {method: 'DELETE', sid: adminSid});
  assert.equal(del.json.ok, 1);
  const list2 = await api('columns');
  assert.ok(!(list2.json || []).some(c => c.name === nm), '删除后不应再出现');
});

// ============ ③ 后台封锁：普通用户访问 /admin 被 302；后台接口 403 ============
test('③ 后台封锁：普通用户 GET /admin 302 回前台（未登录可看登录壳）；admin 接口 403', {skip: S}, async () => {
  const u = await mkUser('qa_gate');
  const page = await fetch(`${BASE}/admin`, {headers: {cookie: `sid=${u.sid}`}, redirect: 'manual', signal: AbortSignal.timeout(8000)});
  assert.equal(page.status, 302, '普通用户访问 /admin 应 302');
  assert.ok((page.headers.get('location') || '').endsWith('/'), '302 应回前台');
  const anon = await fetch(`${BASE}/admin`, {redirect: 'manual', signal: AbortSignal.timeout(8000)});
  assert.equal(anon.status, 200, '未登录应可看后台登录壳');
  const st = await api('admin/stats', {sid: u.sid});
  assert.equal(st.res.status, 403, '普通用户调后台接口应 403');
});

// ============ ②二期 主页 8 项：公告/主题/精选/相册/动态/分享/徽章/留言板 ============
test('②二期 主页 8 项：保存回环 + 精选越权 400 + 主题白名单 + 留言开关/删除 + 动态隐私', {skip: S}, async () => {
  await db.execute("DELETE FROM throttle WHERE k LIKE 'hm:%'"); // lim(10/时) 跨轮累积误伤（reg:/rt:/meem: 同类先例）
  const u = await mkUser('qa_hp8');
  const full = {
    bio: 'B', banner: '', skills: 'Go', links: [],
    notice: '**公告**：欢迎', theme: 'indigo', featured: [],
    share_title: '我的主页', share_desc: '来看看',
    show_activity: 1, allow_msg: 1, gallery: ['/uploads/gl_test.png'],
  };
  const sv = await api('me/homepage', {method: 'POST', sid: u.sid, body: full});
  assert.equal(sv.json.ok, 1);
  assert.equal(sv.json.theme, 'indigo');
  assert.equal(sv.json.gallery.length, 1);
  assert.equal(sv.json.notice, '**公告**：欢迎');
  const pub = await api('u/' + u.name);
  assert.equal(pub.json.user.theme, 'indigo');
  assert.equal(pub.json.user.share_title, '我的主页');
  assert.equal(pub.json.user.share_desc, '来看看');
  assert.equal(pub.json.user.allow_msg, 1);
  assert.ok(Array.isArray(pub.json.user.gallery) && pub.json.user.gallery.length === 1);
  assert.ok(pub.json.badges && pub.json.badges.days >= 0 && pub.json.badges.posts === 0, '应返回徽章统计');
  assert.ok(Array.isArray(pub.json.activity) && Array.isArray(pub.json.featured) && pub.json.msgs);
  // 精选越权：引用 admin 的文章 id 应 400
  await ensureAdmin();
  const cr = await api('admin/posts', {method: 'POST', sid: adminSid, body: {title: 'feat_' + uniq(), tags: '', summary: 's', body: 'b', status: 'pub'}});
  assert.equal(cr.json.ok, 1);
  const badF = await api('me/homepage', {method: 'POST', sid: u.sid, body: {...full, featured: [cr.json.id]}});
  assert.equal(badF.res.status, 400, '精选他人文章应 400');
  // 主题色白名单：非法值回落空
  const th = await api('me/homepage', {method: 'POST', sid: u.sid, body: {...full, theme: 'evil;drop'}});
  assert.equal(th.json.theme, '', '非法主题色应回落空');
  // 留言板：留言→可见→留言人可删
  const u2 = await mkUser('qa_hp8b');
  const mg = await api('u/' + u2.name + '/msg', {method: 'POST', sid: u.sid, body: {body: '你好呀'}});
  assert.equal(mg.json.ok, 1);
  const pub2 = await api('u/' + u2.name);
  assert.equal(pub2.json.msgs.total, 1);
  assert.equal(pub2.json.msgs.list[0].body, '你好呀');
  const del = await api('home_msgs/' + mg.json.id, {method: 'DELETE', sid: u.sid});
  assert.equal(del.json.ok, 1, '留言人应可删自己留言');
  // 开关：allow_msg=0 拒新留言；show_activity=0 不返回动态
  const off = await api('me/homepage', {method: 'POST', sid: u2.sid, body: {...full, notice: '', theme: '', featured: [], share_title: '', share_desc: '', show_activity: 0, allow_msg: 0, gallery: []}});
  assert.equal(off.json.allow_msg, 0);
  assert.equal(off.json.show_activity, 0);
  const mg2 = await api('u/' + u2.name + '/msg', {method: 'POST', sid: u.sid, body: {body: '还能发吗'}});
  assert.equal(mg2.res.status, 400, 'allow_msg=0 应拒绝新留言');
  const pub3 = await api('u/' + u2.name);
  assert.equal(pub3.json.activity.length, 0, 'show_activity=0 不应返回动态');
  // 页主可删他人留言
  const mg4 = await api('u/' + u.name + '/msg', {method: 'POST', sid: u2.sid, body: {body: '给 qa_hp8 留言'}});
  assert.equal(mg4.json.ok, 1);
  const delByOwner = await api('home_msgs/' + mg4.json.id, {method: 'DELETE', sid: u.sid});
  assert.equal(delByOwner.json.ok, 1, '页主应可删自己主页的留言');
});

test('teardown', {skip: S}, async () => {
  if (db) await db.end();
});
