// tests/phase0.static.test.mjs
// Phase 0 静态回归 + T4 分层结构回归（部署一致性 / 验证重置通知 / 安全治理 / 分层约束）
// 无需数据库与运行中的服务，直接执行：node --test tests/phase0.static.test.mjs
// 逐项对应 docs/arch-v2.1.md §5 任务表 T1/T2/T3/T4 验收标准与 §7 共享约定。
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const serverJs = read('server.js');
const pkg = JSON.parse(read('package.json'));
const lock = read('package-lock.json');
const envEx = read('.env.example');
const compose = read('docker-compose.yml');
const readme = read('README.md');
const configJs = read('src/config.js');
const utilJs = read('src/lib/util.js');
const schemaSql = read('src/db/schema.sql');
const tokensJs = read('src/db/repos/tokens.js');
const usersJs = read('src/db/repos/users.js');
const postsJs = read('src/db/repos/posts.js');
const modRepoJs = read('src/db/repos/moderation.js');
const authRoute = read('src/routes/auth.js');
const postsRoute = read('src/routes/posts.js');
const notifyRoute = read('src/routes/notify.js');
const adminRoute = read('src/routes/admin.js');
const secJs = read('src/middlewares/security.js');
const guardJs = read('src/middlewares/guard.js');
const modJs = read('src/services/moderation.js');
const notifySvc = read('src/services/notify.js');
const depJs = read('scripts/check-deps.mjs');
const sql = read('scripts/migrations/2.1.sql');
const indexHtml = read('public/index.html');
const appJs = read('public/app.js');
const adminJs = read('public/admin.js');

const listJs = dir => fs.readdirSync(path.join(ROOT, dir), {withFileTypes: true}).flatMap(e =>
  e.isDirectory() ? listJs(path.join(dir, e.name)) : (e.name.endsWith('.js') ? [path.join(dir, e.name)] : []));
const allAppJs = ['server.js', ...listJs('src')];

// ============ T1 部署与依赖一致性 ============

test('T1-a package.json / package-lock 无 pg 且 mysql2 已声明', () => {
  assert.ok(!('pg' in (pkg.dependencies || {})), 'package.json dependencies 不应含 pg');
  assert.ok(!('pg' in (pkg.devDependencies || {})), 'package.json devDependencies 不应含 pg');
  assert.ok(pkg.dependencies.mysql2, 'dependencies 应声明 mysql2');
  assert.ok(!('pdfjs-dist' in (pkg.dependencies || {})), 'pdfjs-dist npm 包运行时未使用，不应再声明（P3-10）');
  assert.ok(!lock.includes('"node_modules/pg'), 'package-lock 不应含 pg 相关包');
  assert.ok(!/"pg"\s*:/.test(lock), 'package-lock 不应含 "pg" 依赖键');
  assert.ok(!/"pg-/.test(lock), 'package-lock 不应含 pg-* 子包');
  assert.ok(lock.includes('"node_modules/mysql2"'), 'package-lock 应锁定 mysql2');
  assert.ok(!lock.includes('"node_modules/pdfjs-dist"'), 'package-lock 不应再锁定 pdfjs-dist（P3-10）');
  assert.ok(!fs.existsSync(path.join(ROOT, 'node_modules', 'pg')), 'node_modules 不应存在 pg 目录');
});

test('T1-b .env.example 变量名与 src/config.js 读取的 E.DB_* 一致', () => {
  for (const v of ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    assert.ok(new RegExp(`^${v}=`, 'm').test(envEx), `.env.example 应含 ${v}`);
    assert.ok(configJs.includes(`E.${v}`), `src/config.js 应读取 E.${v}`);
  }
  assert.ok(!envEx.includes('DATABASE_URL'), '.env.example 不应残留 DATABASE_URL');
});

test('T1-c docker-compose.yml 为 mysql:8 + utf8mb4，凭据与 .env.example 默认一致', () => {
  assert.ok(/image:\s*mysql:8/.test(compose), 'compose 镜像应为 mysql:8');
  assert.ok(compose.includes('utf8mb4'), 'compose 应配置 utf8mb4');
  const user = /^DB_USER=(.+)$/m.exec(envEx)[1].trim();
  const pass = /^DB_PASSWORD=(.+)$/m.exec(envEx)[1].trim();
  const name = /^DB_NAME=(.+)$/m.exec(envEx)[1].trim();
  assert.ok(compose.includes(`MYSQL_USER: ${user}`), 'MYSQL_USER 应与 DB_USER 默认值一致');
  assert.ok(compose.includes(`MYSQL_PASSWORD: ${pass}`), 'MYSQL_PASSWORD 应与 DB_PASSWORD 默认值一致');
  assert.ok(compose.includes(`MYSQL_DATABASE: ${name}`), 'MYSQL_DATABASE 应与 DB_NAME 默认值一致');
});

test('T1-d README 无 PostgreSQL 残留口径', () => {
  assert.ok(!/postgres|5432/i.test(readme), 'README 不应出现 postgres/PostgreSQL/5432');
  assert.ok(/MySQL\s*8/.test(readme), 'README 应采用 MySQL 8 口径');
});

test('T1-e scripts/check-deps.mjs 逻辑正确且 npm start 串联', () => {
  assert.ok(depJs.includes("'mysql2'") || depJs.includes('"mysql2"'), 'check-deps 应自检 mysql2');
  assert.ok(depJs.includes("'pdf.mjs'") && depJs.includes("'pdfjs'"), 'check-deps 应自检 vendor/pdfjs 构建文件（P3-10）');
  assert.ok(!depJs.includes("'pdfjs-dist'") && !depJs.includes('"pdfjs-dist"'), 'check-deps 不应再硬依赖 pdfjs-dist npm 包');
  assert.ok(/process\.exit\(1\)/.test(depJs), '依赖缺失时应 exit 1 中止启动');
  assert.ok(/await import\(/.test(depJs), '应动态 import 校验可加载性');
  assert.ok(pkg.scripts.start.includes('check-deps.mjs'), 'npm start 应前置 check-deps');
  assert.ok(/check-deps\.mjs\s*&&/.test(pkg.scripts.start), 'check-deps 应与 server 启动串联（&&）');
  // 实际执行一次自检（本机已安装依赖 → 应通过）
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'check-deps.mjs')], {stdio: 'pipe'});
});

// P0 回归：schema.sql 以 `--` 注释开头的段（users 建表）不得在解析时被丢弃，空库启动必须能建出 users 表
test('T1-f schema 解析剥注释后所有语句以 CREATE 开头且含 users 表', async () => {
  const {parseSchema} = await import('../src/db/schema-parse.js');
  const sql = read('src/db/schema.sql');
  const stmts = parseSchema(sql);
  assert.ok(stmts.length >= 15, `解析出的建表语句应 ≥15，实际 ${stmts.length}`);
  assert.ok(stmts.every(s => s.startsWith('CREATE')), '过滤后每段都应以 CREATE 开头');
  assert.ok(stmts.some(s => /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+users/i.test(s)),
    'users 建表语句不能被丢弃（首段带 -- 注释时必须剥掉后再过滤）');
  // 与旧实现对照：不剥注释会丢掉 users 段（锁死修复语义）
  const legacy = sql.split(';').map(s => s.trim()).filter(s => s.startsWith('CREATE'));
  assert.ok(!legacy.some(s => /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+users/i.test(s)),
    '前置条件：旧过滤逻辑确实会丢 users 段，否则本回归失去意义');
});

// ============ T2 验证 / 重置 / 通知地基 ============

test('T2-f use() 采用 SELECT→DELETE→affectedRows，具备一次性语义', () => {
  assert.ok(/const use=t=>async kind=>/.test(tokensJs), 'use() 应保持既定调用形态');
  assert.ok(tokensJs.includes("q1('SELECT uid FROM tokens WHERE h=? AND kind=? AND exp>?'"),
    'use() 应先 SELECT 拿记录（含过期过滤）');
  assert.ok(tokensJs.includes("q('DELETE FROM tokens WHERE h=? AND kind=?'"),
    'use() 应再 DELETE（用 q() 而非 q1）');
  assert.ok(/d\.affectedRows>0\?r:null/.test(tokensJs), 'use() 应以 affectedRows 判定消费成功（并发仅一次生效）');
  assert.ok(!/q1\(\s*['"`]\s*DELETE/.test(tokensJs), '不得用 q1 执行 DELETE');
});

test('T2-g verify 成功路径置 verified=1 并 redirect #/v/ok', () => {
  assert.ok(authRoute.includes("r.get('/verify'"), '应存在 GET /api/verify');
  assert.ok(usersJs.includes('UPDATE users SET verified=1 WHERE id=?'), 'verify 应置 verified=1');
  assert.ok(authRoute.includes("'/#/v/'+(r?'ok':'bad')"), 'verify 应重定向到 /#/v/ok 或 /#/v/bad');
});

test('T2-h reset 可改密 + 清会话，过期/重放返回 400', () => {
  assert.ok(authRoute.includes("r.post('/reset'"), '应存在 POST /api/reset');
  assert.ok(usersJs.includes('UPDATE users SET pw=?,verified=1 WHERE id=?'),
    'reset 应改密；reset→verified=1 语义按 arch §7-14 保留');
  assert.ok(read('src/db/repos/sess.js').includes('DELETE FROM sess WHERE uid=?'), 'reset 应清空该用户全部会话');
  assert.ok(authRoute.includes('链接无效或已过期'), '无效/过期/重放 token 应报错（bad() 默认 400）');
});

test('T2-i notify 列表无「对已解析对象再 JSON.parse」写法', () => {
  const parses = notifyRoute.match(/JSON\.parse\(/g) || [];
  assert.equal(parses.length, 1, 'notify 路由应仅保留一处防御式 JSON.parse');
  assert.ok(notifyRoute.includes("typeof x.payload==='string'?JSON.parse(x.payload||'{}')"),
    'payload 仅在 typeof string 时才 parse（Bug-B 修复）');
});

test('T2-j read-all 按 uid 全量置 rd=1，前端已接通，单条 read 未破坏', () => {
  assert.ok(notifyRoute.includes("r.post('/notify/read-all'"), '应存在 POST /api/notify/read-all');
  assert.ok(read('src/db/repos/notifies.js').includes('UPDATE notifies SET rd=1 WHERE uid=?'),
    'read-all 应按 uid 全量置 rd=1（无 id 条件）');
  assert.ok(notifyRoute.includes("r.post('/notify/read'"), '单条 read 接口应保留');
  assert.ok(appJs.includes('notify/read-all'), '前端「全部已读」应调用 read-all（app.js）');
  assert.ok(!/id:\s*0/.test(appJs), '不应再发 {id:0} 假全部已读');
});

// ============ T3 安全加固与治理 ============

test('T3-k 附件删除：path.resolve 包含性校验、保留点号、拒绝穿越', () => {
  const at = adminRoute.indexOf("router.delete('/admin/uploads/:name'");
  assert.ok(at >= 0, '应存在附件删除路由');
  const delRoute = adminRoute.slice(at, at + 700);
  assert.ok(delRoute.includes('/[\\\\/]/.test(nm)'), '应拒绝路径分隔符');
  assert.ok(delRoute.includes('path.basename(nm)'), '应做 path.basename 清洗');
  assert.ok(delRoute.includes('path.resolve(UP'), '应以 path.resolve 做包含性校验');
  assert.ok(delRoute.includes('startsWith(root+path.sep)'), '解析结果必须仍在 uploads 之内（防 .. 逃逸）');
  assert.ok(!delRoute.includes("nm.includes('..')"), '不得用 includes("..") 一刀切（会误拒 a..b.png）');
  // 删除端保留点号：允许字符类含 .（与上传端清洗规则一致），点号文件名可命中真实文件
  assert.ok(adminRoute.includes('/^[\\p{L}\\p{N}_.\\-]+$/u'), '删除端文件名校验正则应保留点号');
});

test('T3-l design-archive 收纳设计资产，public/ 仅剩核心文件且不再被暴露', () => {
  const archived = fs.readdirSync(path.join(ROOT, 'design-archive'));
  assert.ok(archived.length >= 2, 'design-archive/ 应至少保留迁出的 preview/template');
  assert.ok(archived.includes('preview.html') && archived.includes('template-v4.html'), '原 preview/template 应已迁出');
  const pub = fs.readdirSync(path.join(ROOT, 'public')).sort();
  assert.deepEqual(pub, ['admin.html', 'admin.js', 'app.css', 'app.js', 'index.html', 'lib.js', 'vendor'], 'public/ 应仅剩核心文件 + vendor 资产目录');
  assert.ok(!serverJs.includes('design-archive'), 'server.js 不应挂载 design-archive');
  assert.ok(serverJs.includes('express.static(PUB'), 'express.static 只服务 PUB（public/）');
  assert.ok(configJs.includes("PUBLIC_DIR:path.join(ROOT,'public')"), 'config.PUBLIC_DIR 应指向 public/ 目录');
});

test('T3-m security.js 三个安全头全局挂载', () => {
  assert.ok(secJs.includes("res.set('X-Content-Type-Options','nosniff')"), '应设 X-Content-Type-Options');
  assert.ok(secJs.includes("res.set('Referrer-Policy'"), '应设 Referrer-Policy');
  assert.ok(secJs.includes("res.set('X-Frame-Options'"), '应设 X-Frame-Options');
  assert.ok(serverJs.includes('app.use(security)'), 'server.js 应全局挂载 security');
  assert.ok(serverJs.indexOf('app.use(security)') < serverJs.indexOf("app.use('/api'"),
    'security 应挂在路由之前');
});

test('T3-n 搜索两处入口均经 likeEsc 转义 % _ \\', () => {
  assert.ok(utilJs.includes("replace(/[\\\\%_]/g,c=>'\\\\'+c)"), 'likeEsc 应转义 \\ % _');
  assert.ok(postsRoute.includes('likeEsc(kw)'), '关键词搜索入口应走 likeEsc');
  assert.ok(postsRoute.includes('likeEsc(tag)'), '标签搜索入口应走 likeEsc');
  const likeCount = (postsJs.match(/LIKE \?/g) || []).length;
  assert.equal(likeCount, 4, 'LIKE 参数化占位共 4 处（kw 三列 + tag 一处），且均经 likeEsc');
  assert.ok(usersJs.includes('likeEsc(kw)'), 'searchMention 的 kw 应走 likeEsc（防 %/_ 放宽匹配）');
});

test('T3-o 2.1.sql ①⑨ 幂等且与 schema.sql 不冲突，新表/新列定义一致', () => {
  for (const col of ['mute_until', 'banned', 'ban_reason']) {
    assert.ok(sql.includes(`column_name='${col}'`), `迁移应以 information_schema 检查 ${col}（幂等）`);
  }
  assert.ok(/CREATE TABLE IF NOT EXISTS sensitive_words/.test(sql), '⑨ sensitive_words 应 IF NOT EXISTS');
  assert.ok(sql.includes("INSERT IGNORE INTO settings(k,v) VALUES('sw_action','reject')"), 'sw_action 默认值应幂等写入');
  // SCHEMA 内联治理列与迁移列定义一致（类型/默认值不冲突）
  assert.ok(schemaSql.includes('mute_until BIGINT NOT NULL DEFAULT 0'), 'SCHEMA mute_until 定义一致');
  assert.ok(schemaSql.includes('banned TINYINT(1) NOT NULL DEFAULT 0'), 'SCHEMA banned 定义一致');
  assert.ok(schemaSql.includes("ban_reason VARCHAR(200) NOT NULL DEFAULT ''"), 'SCHEMA ban_reason 定义一致');
  assert.ok(/CREATE TABLE IF NOT EXISTS sensitive_words\(id INT AUTO_INCREMENT PRIMARY KEY,word VARCHAR\(64\) NOT NULL,UNIQUE KEY uniq_word\(word\)\)/.test(schemaSql),
    'SCHEMA 与迁移的 sensitive_words 结构一致');
  // —— T5/T6 新表与新列（schema.sql ↔ 2.1.sql 定义必须一致） ——
  for (const col of ['uid', 'cover', 'column_id']) {
    assert.ok(sql.includes(`column_name='${col}'`), `迁移应以 information_schema 检查 posts.${col}（幂等）`);
  }
  assert.ok(schemaSql.includes('uid INT NOT NULL DEFAULT 1'), 'SCHEMA posts.uid 定义一致');
  assert.ok(schemaSql.includes("cover VARCHAR(255) NOT NULL DEFAULT ''"), 'SCHEMA posts.cover 定义一致');
  assert.ok(schemaSql.includes('column_id INT DEFAULT NULL'), 'SCHEMA posts.column_id 定义一致');
  for (const col of ['parent_id', 'likes', 'thanks']) {
    assert.ok(sql.includes(`column_name='${col}'`), `迁移应以 information_schema 检查 comments.${col}（幂等）`);
  }
  assert.ok(schemaSql.includes('parent_id INT DEFAULT NULL'), 'SCHEMA comments.parent_id 定义一致');
  assert.ok(schemaSql.includes('likes INT NOT NULL DEFAULT 0'), 'SCHEMA comments.likes 定义一致');
  assert.ok(schemaSql.includes('thanks INT NOT NULL DEFAULT 0'), 'SCHEMA comments.thanks 定义一致');
  // FK：comments.parent_id 自引用 CASCADE / posts.column_id SET NULL / post_revisions.pid CASCADE
  assert.ok(/fk_c_par FOREIGN KEY\(parent_id\) REFERENCES comments\(id\) ON DELETE CASCADE/.test(schemaSql.replace(/\s+/g, ' ')),
    'SCHEMA comments.parent_id FK 应 CASCADE');
  assert.ok(/fk_p_col FOREIGN KEY\(column_id\) REFERENCES columns\(id\) ON DELETE SET NULL/.test(schemaSql.replace(/\s+/g, ' ')),
    'SCHEMA posts.column_id FK 应 SET NULL');
  assert.ok(/fk_r_p FOREIGN KEY\(pid\) REFERENCES posts\(id\) ON DELETE CASCADE/.test(schemaSql.replace(/\s+/g, ' ')),
    'SCHEMA post_revisions.pid FK 应 CASCADE');
  // 新表结构（列名/类型/默认值）两边一致（比较时去掉全部空白，避免排版差异）
  const tight = s => s.replace(/\s+/g, '');
  const schemaT = tight(schemaSql), sqlT = tight(sql);
  for (const frag of [
    'pidINTNOTNULL,revINTNOTNULL,titleVARCHAR(160)NOTNULL,tagsVARCHAR(255)NOTNULLDEFAULT\'\',summaryVARCHAR(400)NOTNULLDEFAULT\'\',bodyMEDIUMTEXTNOTNULL,uidINTNOTNULL,tsBIGINT,UNIQUEKEYuniq_rev(pid,rev)',
  ]) {
    assert.ok(schemaT.includes(frag), `SCHEMA post_revisions 列定义应一致：${frag.slice(0, 40)}…`);
    assert.ok(sqlT.includes(frag), `迁移 post_revisions 列定义应一致：${frag.slice(0, 40)}…`);
  }
  assert.ok(sqlT.includes('CREATETABLEIFNOTEXISTSpost_revisions('), '迁移 post_revisions 应 IF NOT EXISTS');
  const colFrag = 'idINTAUTO_INCREMENTPRIMARYKEY,nameVARCHAR(60)NOTNULL,introVARCHAR(400)NOTNULLDEFAULT\'\',sortINTNOTNULLDEFAULT0,tsBIGINT';
  assert.ok(schemaT.includes(colFrag), 'SCHEMA columns 结构一致');
  assert.ok(sqlT.includes(colFrag), '迁移 columns 结构一致');
  const prefFrag = 'uidINTPRIMARYKEY,email_notifyTINYINT(1)NOTNULLDEFAULT0';
  assert.ok(schemaT.includes(prefFrag), 'SCHEMA user_prefs.email_notify 默认 0');
  assert.ok(sqlT.includes(prefFrag), '迁移 user_prefs.email_notify 默认 0');
  // users 新列（T11 昵称/头像/签名）
  assert.ok(schemaSql.includes("nickname VARCHAR(32) NOT NULL DEFAULT ''"), 'SCHEMA users.nickname 定义一致');
  assert.ok(schemaSql.includes("avatar VARCHAR(255) NOT NULL DEFAULT ''"), 'SCHEMA users.avatar 定义一致');
  assert.ok(schemaSql.includes("sign VARCHAR(200) NOT NULL DEFAULT ''"), 'SCHEMA users.sign 定义一致');
  for (const col of ['nickname', 'avatar', 'sign']) {
    assert.ok(sql.includes(`column_name='${col}'`), `迁移应以 information_schema 检查 users.${col}（幂等）`);
  }
  // —— T12 新表 likes/messages/links（schema.sql ↔ 2.1.sql 同源） ——
  const likesFrag = 'likes(uidINTNOTNULL,cidINTNOTNULL,kindVARCHAR(8)NOTNULL,tsBIGINT,PRIMARYKEY(uid,cid,kind),';
  assert.ok(schemaT.includes(likesFrag), 'SCHEMA likes 列定义一致');
  assert.ok(sqlT.includes(likesFrag), '迁移 likes 列定义一致');
  assert.ok(/fk_l_u FOREIGN KEY\(uid\) REFERENCES users\(id\) ON DELETE CASCADE/.test(schemaSql), 'SCHEMA likes.uid FK CASCADE');
  assert.ok(/fk_l_c FOREIGN KEY\(cid\) REFERENCES comments\(id\) ON DELETE CASCADE/.test(schemaSql), 'SCHEMA likes.cid FK CASCADE');
  const msgFrag = 'uidINTNOTNULL,bodyVARCHAR(1000)NOTNULL,statusVARCHAR(16)NOTNULLDEFAULT\'pending\',tsBIGINT,reply_bodyVARCHAR(1000)NOTNULLDEFAULT\'\',reply_uidINTDEFAULTNULL,reply_tsBIGINT,';
  assert.ok(schemaT.includes(msgFrag), 'SCHEMA messages 列定义一致（含站长回复三列）');
  assert.ok(sqlT.includes(msgFrag), '迁移 messages 列定义一致（含站长回复三列）');
  const linkFrag = 'nameVARCHAR(60)NOTNULL,urlVARCHAR(255)NOTNULL,introVARCHAR(200)NOTNULLDEFAULT\'\',sortINTNOTNULLDEFAULT0,tsBIGINT';
  assert.ok(schemaT.includes(linkFrag), 'SCHEMA links 列定义一致');
  assert.ok(sqlT.includes(linkFrag), '迁移 links 列定义一致');
});

test('T3-p moderation.filterText 大小写不敏感，sw_action 两态处置', () => {
  assert.ok(modJs.includes('toLowerCase()'), 'filterText/词表应统一小写（大小写不敏感）');
  assert.ok(/const filterText=t=>/.test(modJs), '应导出 filterText');
  assert.ok(postsRoute.includes("const act=await setK('sw_action')||'reject'"), 'sw_action 默认 reject');
  assert.ok(postsRoute.includes("if(act!=='pending')return bad(res,'内容包含违禁词',400)"), 'reject → 400');
  assert.ok(postsRoute.includes('forcePending=true'), 'pending → 强制待审');
  assert.ok(postsRoute.includes("trust?'ok':'pending'"), '待审评论 status=pending');
});

test('T3-q guard 三种拦截文案含原因/到期，登录 ban 也拦截', () => {
  assert.ok(guardJs.includes("if(u.banned)return res.status(403).json({err:'账号已被封禁：'+(u.ban_reason||'无')})"),
    'guard banned 拦截应含 ban_reason');
  assert.ok(guardJs.includes('m===-1||m>now()'), 'guard 应区分永久禁言与到期禁言');
  assert.ok(guardJs.includes("(m===-1?'永久':fmt(m))"), 'guard 禁言文案应含「永久」或到期时间');
  assert.ok(authRoute.includes("if(u.banned)return bad(res,'账号已被封禁：'+(u.ban_reason||'无'),403)"),
    '登录接口应同口径拦截 ban');
});

test('T3-r mute/ban API：days 白名单、-1 永久、站内信通知、拒绝处置 admin、affectedRows 判定', () => {
  assert.ok(adminRoute.includes("if(![1,7,30,-1].includes(d))return bad(res,'days 仅支持 1/7/30/-1')"),
    'days 白名单应为 1/7/30/-1');
  assert.ok(adminRoute.includes('const until=d===-1?-1:now()+d*86400'), '-1 应映射永久');
  assert.ok(adminRoute.includes("{title:'你已被禁言'"), '禁言应发站内信');
  assert.ok(adminRoute.includes("{title:'你的账号已被封禁'"), '封禁应发站内信');
  assert.ok(modRepoJs.includes('role<>"admin"'), 'mute/ban 应拒绝处置 admin');
  const tail = adminRoute.slice(adminRoute.indexOf('/admin/users/:id/mute'));
  assert.ok(tail.includes('if(!r.affectedRows)'), 'mute/ban/unmute/unban 应以 affectedRows 判定结果');
  assert.ok(/q\('UPDATE users SET mute_until=\? WHERE id=\? AND role<>"admin"'/.test(modRepoJs), 'mute 应用 q() 判定');
  assert.ok(/q\('UPDATE users SET banned=1,ban_reason=\? WHERE id=\? AND role<>"admin"'/.test(modRepoJs), 'ban 应用 q() 判定');
});

// ============ 共享约定 ============

test('共享-s 全局无 q1 用于 INSERT/UPDATE/DELETE', () => {
  for (const f of [...allAppJs, 'scripts/check-deps.mjs']) {
    const src = read(f);
    const calls = src.match(/q1\(\s*['"`]\s*\w+/g) || [];
    for (const c of calls) {
      const kw = /q1\(\s*['"`]\s*(\w+)/.exec(c)[1].toUpperCase();
      assert.equal(kw, 'SELECT', `${f} 的 q1() 只允许 SELECT，发现: ${c}`);
    }
    assert.ok(!/q1\(\s*['"`]\s*(INSERT|UPDATE|DELETE)/i.test(src), `${f} 不得用 q1 执行写操作`);
  }
});

test('共享-t 无对 JSON 列的二次 JSON.parse，写入仅 stringify 一次', () => {
  assert.ok(notifySvc.includes('JSON.stringify(payload||{})'), 'notify 写入应 stringify 一次');
  const bare = notifyRoute.match(/JSON\.parse\(x\.payload\)/g) || [];
  assert.equal(bare.length, 0, '不得对 payload 裸 JSON.parse');
  const guarded = notifyRoute.match(/typeof x\.payload==='string'\?JSON\.parse/g) || [];
  assert.equal(guarded.length, 1, '唯一 JSON.parse 必须带 typeof string 守卫');
});

test('共享-u 全部新增/改动 JS 文件通过 node --check', () => {
  for (const f of [...allAppJs, 'scripts/check-deps.mjs']) {
    execFileSync(process.execPath, ['--check', path.join(ROOT, f)], {stdio: 'pipe'});
  }
});

// ============ T4 分层约束 ============

test('T4-a server.js 为 ≤50 行 bootstrap，不含 SQL 与业务逻辑', () => {
  const lines = serverJs.split('\n').filter(l => l.trim().length);
  assert.ok(lines.length <= 50, `server.js 非空行应 ≤50，当前 ${lines.length}`);
  assert.ok(!/\b(SELECT|INSERT INTO|UPDATE |DELETE FROM)\b/.test(serverJs), 'server.js 不应含 SQL');
  assert.ok(serverJs.includes("require('./src/config')"), '应从 src/config 读取配置');
  assert.ok(serverJs.includes("require('./src/db/init')"), '应从 src/db/init 做建表种子');
  assert.ok(serverJs.includes('app.listen('), 'bootstrap 应负责 listen');
});

test('T4-b routes 不写 SQL，SQL 只在 repos', () => {
  for (const f of listJs('src/routes')) {
    const src = read(f);
    assert.ok(!/q1?\(\s*['"`]/.test(src), `${f} 不应直接调用 q()/q1()`);
    assert.ok(!/\bSELECT\b|\bINSERT INTO\b|\bDELETE FROM\b|\bUPDATE \w+ SET\b/.test(src), `${f} 不应出现 SQL 语句`);
    assert.ok(!/require\(['"]\.\.\/db\/pool['"]\)/.test(src), `${f} 不应依赖连接池`);
  }
  // repos 层应持有 SQL
  assert.ok(usersJs.includes('SELECT') && usersJs.includes('UPDATE users SET'), 'users repo 应收口 SQL');
});

test('T4-e POST /admin/posts 守卫为 auth（创建=staff；编辑=作者或 staff）', () => {
  assert.ok(adminRoute.includes("router.post('/admin/posts',auth,"), 'POST /admin/posts 守卫应为 auth（非 staff 作者可编辑自己的文章）');
  assert.ok(!adminRoute.includes("router.post('/admin/posts',staff,"), '不得用 staff 守卫拦截非 staff 作者的编辑');
  assert.ok(adminRoute.includes('if(!isStaff(req.u))return bad(res,\'无权限\',403)'), '创建分支应保留 staff 校验');
  assert.ok(adminRoute.includes('if(row.uid!==req.u.id&&!isStaff(req.u))return bad(res,\'无权限\',403)'), '编辑分支应为作者或 staff');
});

test('T4-c API 路由契约齐全（45 条既有契约不回归 + T5/T6/T11 增量）', () => {
  // T4 既有 45 条契约（必须一字不改地保留）
  const legacy = [
    'GET /me', 'POST /register', 'GET /verify', 'POST /resend', 'POST /login', 'POST /logout', 'POST /forgot', 'POST /reset',
    'GET /posts', 'GET /posts/:id', 'POST /posts/:id/comments', 'POST /posts/:id/fav',
    'GET /notify', 'GET /notify/unread', 'POST /notify/read', 'POST /notify/read-all',
    'GET /site',
    'POST /admin/upload', 'POST /admin/site', 'POST /admin/smtp', 'GET /admin/smtp', 'POST /admin/smtp/test',
    'POST /admin/img/:key', 'DELETE /admin/img/:key', 'POST /admin/pdf',
    'GET /admin/stats', 'POST /admin/posts', 'DELETE /admin/posts/:id', 'POST /admin/posts/:id/pin',
    'GET /admin/comments', 'POST /admin/comments/:id', 'DELETE /admin/comments/:id',
    'GET /admin/users', 'POST /admin/users', 'POST /admin/users/:id', 'DELETE /admin/users/:id',
    'GET /admin/words', 'POST /admin/words', 'DELETE /admin/words/:id',
    'POST /admin/users/:id/mute', 'POST /admin/users/:id/unmute', 'POST /admin/users/:id/ban', 'POST /admin/users/:id/unban',
    'GET /admin/uploads', 'DELETE /admin/uploads/:name'
  ];
  // T5/T6/T11 增量 20 条 + T7/T8/T12 增量 15 条
  const added = [
    'GET /posts/:id/related', 'GET /posts/:id/revisions', 'GET /posts/:id/revisions/:rev',
    'POST /posts/:id/revisions/:rev/rollback', 'DELETE /comments/:id',
    'GET /columns', 'GET /columns/:id/posts', 'GET /feed.xml',
    'GET /me/prefs', 'POST /me/prefs',
    'POST /me/password', 'POST /me/email', 'POST /me/profile',
    'POST /me/homepage', 'POST /me/avatar', 'POST /me/banner', 'DELETE /me/avatar',
    'GET /me/posts', 'POST /me/gallery', 'POST /u/:name/msg', 'DELETE /home_msgs/:id',
    'GET /u/:name', 'GET /users/mention',
    'GET /admin/columns', 'POST /admin/columns', 'DELETE /admin/columns/:id',
    'GET /about', 'GET /links', 'GET /sitemap.xml', 'GET /p/:id',
    'GET /messages', 'POST /messages',
    'POST /comments/:id/like', 'POST /comments/:id/thanks',
    'POST /admin/about', 'GET /admin/links', 'POST /admin/links', 'DELETE /admin/links/:id',
    'GET /admin/messages', 'POST /admin/messages/:id', 'POST /admin/messages/:id/reply'
  ];
  const expected = [...legacy, ...added];
  const found = [];
  for (const f of listJs('src/routes')) {
    for (const m of read(f).matchAll(/\b(?:r|router|upload)\.(get|post|delete|put|patch)\('([^']+)'/g)) {
      found.push(`${m[1].toUpperCase()} ${m[2]}`);
    }
  }
  for (const route of legacy) {
    assert.ok(found.includes(route), `45 条既有契约缺失：${route}`);
  }
  assert.deepEqual(found.sort(), expected.slice().sort(), '路由清单应与契约一一对应');
});

test('T4-d 分层文件齐全（config/lib/db/repos/middlewares/services/routes）', () => {
  const must = [
    'src/config.js', 'src/lib/util.js', 'src/db/pool.js', 'src/db/schema.sql', 'src/db/init.js',
    'src/db/repos/users.js', 'src/db/repos/sess.js', 'src/db/repos/tokens.js', 'src/db/repos/posts.js',
    'src/db/repos/comments.js', 'src/db/repos/favs.js', 'src/db/repos/notifies.js', 'src/db/repos/settings.js',
    'src/db/repos/throttle.js', 'src/db/repos/words.js', 'src/db/repos/moderation.js',
    'src/db/repos/revisions.js', 'src/db/repos/columns.js', 'src/db/repos/user_prefs.js',
    'src/db/repos/links.js', 'src/db/repos/likes.js', 'src/db/repos/messages.js',
    'src/middlewares/security.js', 'src/middlewares/session.js', 'src/middlewares/auth.js',
    'src/middlewares/guard.js', 'src/middlewares/limit.js',
    'src/services/mail.js', 'src/services/notify.js', 'src/services/moderation.js', 'src/services/mention.js',
    'src/routes/auth.js', 'src/routes/posts.js', 'src/routes/notify.js', 'src/routes/site.js', 'src/routes/admin.js',
    'src/routes/feed.js', 'src/routes/messages.js'
  ];
  for (const f of must) assert.ok(fs.existsSync(path.join(ROOT, f)), `缺少分层文件 ${f}`);
  assert.ok(!fs.existsSync(path.join(ROOT, 'middlewares')), '根级旧 middlewares/ 应已迁走');
  assert.ok(!fs.existsSync(path.join(ROOT, 'services')), '根级旧 services/ 应已迁走');
});

test('Q10-a 改造回归锁：主页自定义列 / .env 密码覆盖 / 后台拦截 / 专栏下拉（①②③④）', () => {
  // ② schema 与迁移含我的主页 4 列
  const schema = read('src/db/schema.sql');
  for (const c of ['bio', 'banner', 'links', 'skills']) {
    assert.ok(new RegExp(`\\b${c}\\b`).test(schema), `schema.sql users 表应含 ${c} 列`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/migrations/2.2.sql')), '应有 2.2.sql 迁移');
  // ① .env 启动覆盖密码（更新/找回通道）
  const init = read('src/db/init.js');
  assert.ok(init.includes('ADMIN_PASSWORD') && init.includes('findFirstAdmin'), 'init.js 应含 ADMIN_PASSWORD 启动覆盖逻辑');
  // ③ 后台双层拦截：服务端 302 + 前端角色判断
  const srv = read('server.js');
  assert.ok(/isStaff/.test(srv) && /redirect\(302/.test(srv), 'server.js 应含 /admin 服务端拦截');
  const app = read('public/app.js');
  assert.ok(app.includes(`me.role!='user'?'<a class="btn-line sm" href="/admin">进后台`), 'app.js 进后台按钮应按角色隐藏');
  // ④ 后台编辑器专栏下拉 + 前台专栏列表页
  const adm = read('public/admin.js');
  assert.ok(adm.includes("id=\"pcol\"") && adm.includes('column_id'), 'admin.js 编辑器应含专栏下拉并随保存提交 column_id');
  assert.ok(app.includes('colsPage') && app.includes('#/cols'), 'app.js 应含专栏列表页 #/cols');
  // ② 自有域保存端点
  const auth = read('src/routes/auth.js');
  assert.ok(auth.includes("'/me/homepage'") && auth.includes('req.u.id'), '/me/homepage 应存在且只写自有域');
});

test('Q11 主页二期回归锁：8 项列/home_msgs/公告弹窗/主题色/精选/相册/留言开关', () => {
  // schema 与 2.3 迁移含 8 列 + home_msgs 表
  const schema = read('src/db/schema.sql');
  for (const c of ['featured', 'notice', 'theme', 'show_activity', 'share_title', 'share_desc', 'gallery', 'allow_msg']) {
    assert.ok(new RegExp(`\\b${c}\\b`).test(schema), `schema.sql users 表应含 ${c} 列`);
  }
  assert.ok(/CREATE TABLE IF NOT EXISTS home_msgs/.test(schema), 'schema.sql 应含 home_msgs 表');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/migrations/2.3.sql')), '应有 2.3.sql 迁移');
  const mig = read('scripts/migrations/2.3.sql');
  assert.ok(mig.includes('home_msgs') && mig.includes('information_schema.columns'), '2.3.sql 应幂等且含 home_msgs');
  // 后端：精选越权校验 + 留言开关 + 相册白名单回收
  const auth = read('src/routes/auth.js');
  assert.ok(auth.includes('listFeatured') && auth.includes('精选代表作需为你自己已发布'), '精选应做自有 pub 校验');
  assert.ok(auth.includes('allow_msg') && auth.includes('主人已关闭主页留言'), '留言开关应生效');
  assert.ok(auth.includes('hm') && auth.includes('homeMsgs'), '主页留言路由应有限频与 repo');
  const adm = read('src/routes/admin.js');
  assert.ok(adm.includes("'/me/gallery'") && adm.includes('gl_'), '相册上传应有 gl_ 前缀端点');
  // 前端：公告弹窗唯一可点击项 + 5 预设主题 + 8 项编辑面
  const app = read('public/app.js');
  assert.ok(app.includes('我已了解') && app.includes('showNotice'), 'app.js 应含公告弹窗与「我已了解」');
  assert.ok(!/mask\.onclick|addEventListener\('keydown'/.test(app.split('function showNotice')[1].split('function ')[0]), '公告弹窗不应有遮罩/键盘关闭');
  for (const t of ['rose', 'indigo', 'jade', 'amber', 'violet']) assert.ok(app.includes(t), `主题预设缺 ${t}`);
  for (const id of ['hp-notice', 'hp-themes', 'hp-feat', 'hp-gal', 'hp-act', 'hp-msg', 'hp-share-t']) {
    assert.ok(app.includes(id), `编辑面板缺 ${id}`);
  }
  // 主题色仅头部生效 + 弹窗样式
  const css = read('public/app.css');
  assert.ok(css.includes('.u-hwrap.th-') && css.includes('.n-mask') && css.includes('.n-ok'), 'app.css 应含主题色与弹窗样式');
});

test('Q12 三改回归锁：专栏前台同步 / 成员搜索栏 / 留言板结构', () => {
  const app = read('public/app.js');
  const adm = read('public/admin.js');
  const css = read('public/app.css');
  const postsRepo = read('src/db/repos/posts.js');
  // ① 专栏前台同步：列表 SQL 附专栏名 + 首页导航专栏组 + 文章卡专栏标识 + 点击委托
  assert.ok(postsRepo.includes('c.name colName') && postsRepo.includes('LEFT JOIN columns c'), 'SELECT_LIST 应附专栏名（LEFT JOIN columns）');
  assert.ok(!/SELECT_LIST='SELECT[^']*p\.body/.test(postsRepo), 'SELECT_LIST 不应携带 body（Q12 附专栏名后仍须守住）');
  assert.ok(app.includes('COLS') && app.includes('grp-row') && app.includes('#/cols'), '首页导航应含专栏组（COLS/grp-row/#/cols）');
  assert.ok(app.includes('col-tag') && app.includes('data-cid'), '文章卡应含专栏标识 col-tag');
  assert.ok(/closest\('\.col-tag'\)/.test(app), '全局点击委托应处理 .col-tag（防落进 .post 分支）');
  // ② 后台成员搜索栏：文本 + 权限筛选 + 匹配计数 + 状态跨重渲染保留
  for (const id of ['us-q', 'us-role', 'us-cnt']) assert.ok(adm.includes(id), `admin.js 缺成员搜索 ${id}`);
  assert.ok(adm.includes('paintUs') && adm.includes('_usF'), '成员筛选应即时过滤且状态跨重渲染保留');
  // ③ 留言板 UI：头部行结构（chip+时间+删除右锚）+ 发布键归按钮组
  assert.ok(app.includes('msg-hd') && app.includes('msg-del'), 'msgItem 应为头部行结构');
  assert.ok(/msg-form[\s\S]{0,200}hp-btn-row[\s\S]{0,80}msg-send/.test(app), '留言发布键应包 .hp-btn-row');
  assert.ok(css.includes('.msg-hd') && css.includes('.msg-del') && css.includes('.us-bar'), 'app.css 应含 .msg-hd/.msg-del/.us-bar');
});

test('Q13 留言板「暖纸便签墙」回归锁：便签纸输入卡 / 发布主键 / 留言卡色轨 / 空状态 / board 对齐', () => {
  const app = read('public/app.js');
  const css = read('public/app.css');
  // ① 区标题：rose dot + 计数徽章（不再是裸 <b>+small.muted）
  assert.ok(app.includes('b-dot') && app.includes('b-count'), '区标题应含 rose dot 与计数徽章');
  // ② 便签纸输入卡 + 渐变发布主键（msg-form 仍是 Q12 锁定的容器名）
  assert.ok(css.includes('note-card') && css.includes('nc-send'), 'app.css 应含便签纸容器与渐变主键');
  assert.ok(/msg-form::before|msg-form\s*,[^}]*::before/.test(css), '便签纸应有顶部粉条 ::before');
  assert.ok(app.includes('nc-send') && app.includes('msg-send'), '发布键应带 nc-send 且保留 msg-send');
  // ③ 留言卡：左侧粉条色轨 + 头行结构（msg-hd/msg-del 由 Q12 锁定）
  assert.ok(/\.msg-i::before/.test(css), '留言卡应有左侧粉条 ::before');
  assert.ok(css.includes('b-empty') && css.includes('be-ic'), '空状态应含 .b-empty/.be-ic');
  // ④ 独立留言板页对齐 + pending 审核态不再用 opacity:.72（对比度）
  assert.ok(css.includes('.cm.msg-item') && css.includes('msg-reply'), 'boardPage 列表项/回复条应有色轨样式');
  assert.ok(!css.includes('msg-item.pending{opacity:.72'), 'pending 不应再用 opacity:.72（对比度不达标）');
  // ⑤ 可访问性基线：reduced-motion + 触控 44px
  assert.ok(/prefers-reduced-motion/.test(css), '应含 reduced-motion 保护');
  assert.ok(/nc-send\{min-height:44px|\.btn\.nc-send\{[^}]*min-height:44px/.test(css), '发布键应有 44px 触控');
});

test('Q14 头像上传 + 编辑面板便签纸回归锁：上传入口 / 即时生效语义 / 全站展示 / hp-note 文本域', () => {
  const app = read('public/app.js');
  const css = read('public/app.css');
  // ① 头像上传入口：hpEdit 顶部区块（预览/上传/移除/状态），即时落库语义（禁「保存后生效」文案）
  for (const id of ['hp-av-pv', 'hp-av-f', 'hp-av-rm', 'hp-av-st']) assert.ok(app.includes(id), `hpEdit 缺头像控件 ${id}`);
  assert.ok(app.includes('hp-av-row') && app.includes('hp-av-meta'), '头像区块应为 预览+元信息列 双元结构');
  assert.ok(app.includes('立即生效（无需点「保存」）') && app.includes('已更新 · 即时生效'), '头像文案应明示即时生效');
  assert.ok(!/头像[\s\S]{0,200}保存后生效/.test(app), '头像区块文案不得出现「保存后生效」（与横幅语义分叉）');
  // ② 四态反馈 + 2MB 预检 + 确认删除
  assert.ok(app.includes("hp-av-st busy") && app.includes("hp-av-st ok") && app.includes("hp-av-st err"), '头像状态应有 busy/ok/err 四态色阶');
  assert.ok(app.includes('2*1024*1024') && app.includes('头像需小于 2MB'), '应有前端 ≤2MB 预检');
  assert.ok(/confirm\('移除当前头像/.test(app), '移除头像应 confirm');
  // ③ 全站展示补齐：meAv 小组件 + 顶栏/右栏两处调用 + 局部刷新含右栏
  assert.ok(app.includes('const meAv=') && app.includes("meAv('me-av sm')") && app.includes('meAv()'), '应有 meAv 小组件并覆盖顶栏+右栏');
  assert.ok(app.includes('.me-row .me-av'), 'refreshAv 应同步右栏 chip');
  assert.ok(css.includes('img.me-av') && css.includes('object-fit:cover'), 'img.me-av 应裁切圆');
  // ④ 编辑面板便签纸文本域（与留言板 .msg-form 同语言）+ 单行纸感瘦身条（显式类隔离链接行）
  assert.ok(app.includes('hp-note') && /class="hp-note hp-n-tall"><textarea id="hp-bio"/.test(app) && /class="hp-note"><textarea id="hp-notice"/.test(app), 'hp-bio（hp-n-tall）/hp-notice 应包 hp-note 便签纸容器');
  assert.ok(app.includes('input.hp-slip') || (app.match(/class="hp-slip"/g)||[]).length>=5, '5 个单行输入应带 hp-slip 类');
  assert.ok(css.includes('.hp-edit .hp-note::before') && css.includes('.hp-note:focus-within'), '便签纸应有顶部粉条与 focus-within 光晕');
  assert.ok(css.includes('input.hp-slip') && css.includes('background-size:100% 2px') && css.includes('background-clip:padding-box'), 'hp-slip 应有 2px 粉条（padding-box 防边框遮挡）');
  assert.ok(css.includes('hp-n-tall'), 'bio 应有 hp-n-tall 分档 min-height');
  // ⑤ 可访问性基线：aria-live 状态播报 + reduced-motion + 暗色边框代阴影
  assert.ok(app.includes('aria-live="polite"'), '状态行应 aria-live 播报');
  assert.ok(/prefers-reduced-motion/.test(css), '应含 reduced-motion 保护');
  assert.ok(/\[data-theme=dark\] \.hp-av-pv\{box-shadow:none/.test(css), '暗色预览应以边框代阴影');
});

test('Q15 退出登录状态同步回归锁：空状态条件渲染 / 登出路由同步 / 异常兜底刷新', () => {
  const app = read('public/app.js');
  // ① 留言空状态的写留言引导按登录态分支（登录=写下第一条 / 未登录=登录后即可留言）；
  //    allow_msg=0 时不渲染 CTA 行——三态互斥，禁止再出现无条件「写下第一条留言」
  assert.ok(app.includes("me?'写下第一条留言，让这面墙热闹起来':'登录后即可留言，让这面墙热闹起来'"), '空状态 CTA 应按登录态分支文案');
  assert.ok(/allow_msg\?`<small>\$\{me\?/.test(app), '空状态 CTA 应受 allow_msg 门控');
  assert.ok(!/<small>写下第一条留言，让这面墙热闹起来<\/small>`/.test(app), '不得存在无条件写留言 CTA（Q15 状态同步）');
  // ② 登出路由同步：登出成功后若停留在自己的 #/u/ 主页则跳回首页（hash 未变才显式 route）
  assert.ok(/const mine=me\.name/.test(app), '登出前应记录本人用户名（init 后 me=null）');
  assert.ok(/if\(!me&&location\.hash\.startsWith\('#\/u\/'\+encodeURIComponent\(mine\)\)\)location\.hash='#\/';else route\(\)/.test(app), '登出后应在自己主页跳回首页，否则原地重渲染');
  // ③ 登出 API 异常兜底：try/catch 包裹，任何结果下都执行 init()+route() 刷新 UI
  assert.ok(/try\{await api\('logout','POST'\)\}catch\(x\)\{toast\(x\)\}await init\(\)/.test(app), '登出调用应 try/catch 且无论如何都刷新登录态');
});
