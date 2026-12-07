# 技术分享站 v2.1 · 增量架构设计 + 统一任务分解（定稿）

> 产出：架构师 高见远（Gao）· 2026-12-05 · Part A + Part B 合并定稿。
> 与增量 PRD（docs/prd-v2.1.md）交叉签核，零冲突。结论均基于实读代码（文件:行号为当时行号）。

---

## 0. 基线实读结论

- server.js 276 行单体：Express 5 + mysql2/promise + nodemailer；SCHEMA 9 表内联 server.js:57-68；37 个 API 位于 :88-264；响应外形 `{err}`(:18) / `{ok:1}` 或裸资源 JSON。
- **Bug-A**：q1=(await q())[0]（:16）取「行」，use() 对 DELETE 调 q1（:47）→ mysql2 返回 ResultSetHeader 而非行集，恒 undefined → verify(:98) 不置 verified、reset(:120) 恒报「链接无效」。
- **Bug-B**：GET /api/notify 对 mysql2 已解析的 JSON 列再 JSON.parse（:163）→ 有通知即 500。
- 附件删除：`replace(/[\\/\..]/g,'_')`（:263）吞点号，文件永不匹配。
- 通知「全部已读」：前端发 {id:0}（index.html:40），后端 `id=?` 匹配 0 行（:165）。
- PDF 导入假功能：`$('#fp').onchange` 嵌在 `$('#sv').onclick` 内（admin.html:40-63）；:48 `import('/pdf.mjs')` 文件不存在。
- 其他：品牌写死（index.html:4、:114）；署名写死「站长」（:139）；≤880px `.search{display:none}`（app.css:218、:263）；posts 无 uid（:62）；comments 无 parent_id（:63）。
- 依赖：package.json 声明 mysql2/pdfjs-dist 但未安装；node_modules 仅 pg* 残留 + express + nodemailer；.env.example:3 为 `DATABASE_URL=postgres://…`；docker-compose.yml 为 postgres:16；README 写 PostgreSQL。
- 渲染：md() 先 esc 后渲染 + 围栏代码块占位（lib.js:7-19），XSS 基线良好。
- 双主题变量：:root / [data-theme=dark]（app.css:7-48）。

## 1. 增量实现方案 + 架构决策

### 1.1 总体挂载（渐进绞杀者，URL/响应形状不变）
server.js 缩为 ≤50 行 bootstrap；业务迁入 src/；迁移脚本 scripts/migrations/2.1.sql（幂等：ALTER 前查 information_schema）。

```
src/
  config.js                 # env 集中
  db/pool.js + schema.sql + repos/*
  middlewares/{session,auth,guard,limit,security}.js   # guard=封禁/禁言；security=安全头
  services/{mail,notify,mention,moderation,revisions,feed}.js
  routes/{auth,posts,comments,columns,messages,users,notify,site}.js
  routes/admin/{posts,users,moderation,columns,messages,site,uploads}.js
```

### 1.2 渲染三件套选型（无构建约束，vendor 静态映射，不用 CDN）
| 件 | 选型 | 版本 | 引入 | 许可 |
|---|---|---|---|---|
| 代码高亮 | highlight.js（common） | 11.9.x | public/vendor/hljs/（js + github/github-dark css，随 data-theme 切换） | BSD-3 |
| 公式 | KaTeX | 0.16.x | public/vendor/katex/（js+css+fonts/ 全量 woff2，同目录相对路径） | MIT |
| 图表 | mermaid | 10.9.x | public/vendor/mermaid/（懒加载：正文含 ```mermaid 才动态 import） | MIT |
| PDF | pdfjs-dist legacy | 4.x | public/vendor/pdfjs/{pdf.mjs,pdf.worker.mjs} | Apache-2.0 |

理由：版本可锁定可审计、离线可用、express.static 零新增基建；vendor 目录放 VERSION.txt。

### 1.3 md() 渲染管线（强制顺序）
`esc → 围栏代码块抽取占位（```mermaid 分流）→ KaTeX（$$…$$ / $…$，开闭符内侧无空格）→ 块级（标题 id=sec-N 供 TOC）→ inl()（code/媒体/链接/bold/@mchip）→ 代码块还原+hljs.highlightElement → mermaid.run`
esc 全程先行；@mention 正则 `@([\p{L}\p{N}_]{2,20})`（与 NAME 一致，无注入面），渲染 `<a class="mchip" href="#/u/{name}">@name</a>`。

### 1.4 修订历史：全量快照（不用 diff）
保存即快照（rev=MAX+1）；回滚前先快照当前态再写回（历史只增不改）；每文保留最近 50 条（`rev_keep` 可调）；回滚权限=作者或 staff。

### 1.5 @提及
服务端在评论/留言入库后解析；批量查用户；**每条上限 5 人**、自己不通知、同人去重；notify(uid,'mention',{pid,cid,title,anchor:'c'+cid,by})；按 user_prefs.email_notify 决定邮件扇出；防刷 bump('men:'+uid)。UI 输入侧硬限制（第 6 个 toast 拒绝）。

### 1.6 敏感词引擎
表 sensitive_words；services/moderation.filterText() 大小写不敏感子串扫描；settings `sw_action`=reject（默认 400）|pending（转待审）；filterText 是唯一扩展入口。

### 1.7 邮件偏好与通知解耦
notify() 只写 notifies（站内信必达）；fanoutEmail() fire-and-forget，查 user_prefs.email_notify=1（默认 0）才发。

### 1.8 治理模型
users 增列：`mute_until BIGINT`（0=未禁言 / >0 到期时间戳 / -1=永久）、`banned TINYINT`、`ban_reason VARCHAR(200)`。
guard.js 挂写接口；封禁禁止登录（403 带 reason）；禁言=可读不可写；档位 1/7/30/-1。

### 1.9 头像
默认首字母色块（uid%5 → c1..c5）；可选上传 ≤2MB → /uploads（公开）；users.avatar 存 URL。

### 1.10 留言板
messages 平铺时间序；站长回复 reply_body/reply_uid/reply_ts 三列（不复用 comments.parent_id）；先审后发，pending 仅作者与 staff 可见。

## 2. 文件列表

```
server.js                          ☆ bootstrap ≤50 行
package.json / package-lock.json   ☆ 清 pg、装 mysql2/pdfjs-dist
.env.example                       ☆ DATABASE_URL → DB_* 五变量
docker-compose.yml                 ☆ postgres:16 → mysql:8(utf8mb4)
README.md                          ☆ MySQL 8 口径 + 决策语义文档化
scripts/migrations/2.1.sql         ★ 幂等 DDL
scripts/check-deps.mjs             ★ 启动自检
src/…（见 §1.1 全套）               ★
tests/{api,render,moderation}.test.mjs ★ (T9)
public/index.html / admin.html     ☆ 抽内联→app.js/admin.js、新路由、vendor 引入
public/app.js / admin.js / lib.js  ★/☆
public/app.css                     ☆ 新组件样式
public/vendor/{hljs,katex,mermaid,pdfjs}/ ★
```

## 3. 数据结构与接口

### 3.1 DDL（scripts/migrations/2.1.sql，MySQL 8，幂等）

```sql
-- ① 用户扩展
ALTER TABLE users
  ADD COLUMN nickname VARCHAR(32)  NOT NULL DEFAULT '' AFTER name,
  ADD COLUMN avatar   VARCHAR(255) NOT NULL DEFAULT '' AFTER nickname,
  ADD COLUMN sign     VARCHAR(200) NOT NULL DEFAULT '' AFTER avatar,
  ADD COLUMN mute_until BIGINT     NOT NULL DEFAULT 0,
  ADD COLUMN banned   TINYINT(1)   NOT NULL DEFAULT 0,
  ADD COLUMN ban_reason VARCHAR(200) NOT NULL DEFAULT '';

-- ② 专栏 + 文章扩展
CREATE TABLE IF NOT EXISTS columns(
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(60) NOT NULL,
  intro VARCHAR(400) NOT NULL DEFAULT '', sort INT NOT NULL DEFAULT 0, ts BIGINT);
ALTER TABLE posts
  ADD COLUMN uid INT NOT NULL DEFAULT 1,
  ADD COLUMN cover VARCHAR(255) NOT NULL DEFAULT '',
  ADD COLUMN column_id INT DEFAULT NULL,
  ADD KEY posts_uid(uid), ADD KEY posts_col(column_id),
  ADD CONSTRAINT fk_p_u FOREIGN KEY(uid) REFERENCES users(id),
  ADD CONSTRAINT fk_p_col FOREIGN KEY(column_id) REFERENCES columns(id) ON DELETE SET NULL;

-- ③ 评论两级 + 计数
ALTER TABLE comments
  ADD COLUMN parent_id INT DEFAULT NULL,
  ADD COLUMN likes INT NOT NULL DEFAULT 0,
  ADD COLUMN thanks INT NOT NULL DEFAULT 0,
  ADD KEY cmts_parent(parent_id),
  ADD CONSTRAINT fk_c_par FOREIGN KEY(parent_id) REFERENCES comments(id) ON DELETE CASCADE;

-- ④ 修订全量快照
CREATE TABLE IF NOT EXISTS post_revisions(
  id INT AUTO_INCREMENT PRIMARY KEY,
  pid INT NOT NULL, rev INT NOT NULL,
  title VARCHAR(160) NOT NULL, tags VARCHAR(255) NOT NULL DEFAULT '',
  summary VARCHAR(400) NOT NULL DEFAULT '', body MEDIUMTEXT NOT NULL,
  uid INT NOT NULL, ts BIGINT,
  UNIQUE KEY uniq_rev(pid,rev),
  CONSTRAINT fk_r_p FOREIGN KEY(pid) REFERENCES posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_r_u FOREIGN KEY(uid) REFERENCES users(id));

-- ⑤ 点赞/感谢
CREATE TABLE IF NOT EXISTS likes(
  uid INT NOT NULL, cid INT NOT NULL, kind VARCHAR(8) NOT NULL, ts BIGINT,
  PRIMARY KEY(uid,cid,kind),
  CONSTRAINT fk_l_u FOREIGN KEY(uid) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_l_c FOREIGN KEY(cid) REFERENCES comments(id) ON DELETE CASCADE);

-- ⑥ 留言板
CREATE TABLE IF NOT EXISTS messages(
  id INT AUTO_INCREMENT PRIMARY KEY,
  uid INT NOT NULL, body VARCHAR(1000) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending', ts BIGINT,
  reply_body VARCHAR(1000) NOT NULL DEFAULT '', reply_uid INT DEFAULT NULL, reply_ts BIGINT,
  KEY msg_ts(ts), KEY msg_uid(uid,status),
  CONSTRAINT fk_m_u FOREIGN KEY(uid) REFERENCES users(id) ON DELETE CASCADE);

-- ⑦ 友链
CREATE TABLE IF NOT EXISTS links(
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL, url VARCHAR(255) NOT NULL,
  intro VARCHAR(200) NOT NULL DEFAULT '', sort INT NOT NULL DEFAULT 0, ts BIGINT);

-- ⑧ 邮件偏好
CREATE TABLE IF NOT EXISTS user_prefs(
  uid INT PRIMARY KEY, email_notify TINYINT(1) NOT NULL DEFAULT 0,
  CONSTRAINT fk_up_u FOREIGN KEY(uid) REFERENCES users(id) ON DELETE CASCADE);

-- ⑨ 敏感词
CREATE TABLE IF NOT EXISTS sensitive_words(
  id INT AUTO_INCREMENT PRIMARY KEY, word VARCHAR(64) NOT NULL, UNIQUE KEY uniq_word(word));
```

### 3.2 新增/变更 API（保持既有风格：{ok:1} 或裸资源；错误 {err}+4xx/5xx）

**兼容约定**：GET /api/posts 不带 page 仍返回裸数组；带 page 返回 `{list,total,page,size}`（page≥1、size 默认 20 上限 50）。

| 方法 | 路径 | 鉴权 | 要点 |
|---|---|---|---|
| POST | /api/me/password | 登录 | {old,pw}；改后清其他会话 |
| POST | /api/me/email | 登录 | {email,pw}；发新邮验证，通过才替换 |
| GET/POST | /api/me/prefs | 登录 | email_notify 开关 |
| POST | /api/me/profile | 登录 | {nickname,sign} |
| POST/DELETE | /api/me/avatar | 登录 | 上传 ≤2MB / 恢复色块 |
| GET | /api/u/:name | 公开 | 主页数据（user/posts/comments/favs） |
| GET | /api/users/mention?q= | 登录 | 候选 ≤8 |
| GET | /api/columns · /api/columns/:id/posts | 公开 | 专栏列表/分页文章 |
| GET | /api/posts/:id/related | 公开 | ≤5 篇 |
| GET | /api/posts/:id/revisions 等 | 作者或 staff | 列表/详情/rollback |
| POST | /api/posts/:id/comments | 登录+guard | {body,parent_id?}（仅两级） |
| DELETE | /api/comments/:id | 本人或 staff | 删自己的评论 |
| POST | /api/comments/:id/like \| /thanks | 登录 | 切换式，再次调用取消 |
| POST | /api/notify/read-all | 登录 | 真·全部已读 |
| GET/POST | /api/messages | 公开/登录+guard | 留言板；pending 仅本人/staff |
| GET | /api/links | 公开 | 友链 |
| GET | /feed.xml · /sitemap.xml | 公开 | RSS 2.0 / urlset |
| POST | /api/admin/posts | staff | 增 cover/column_id；写修订快照 |
| … | /api/admin/columns\|words\|links\|about | boss | CRUD/编辑 |
| POST | /api/admin/users/:id/mute\|unmute\|ban\|unban | boss | days:1\|7\|30\|-1 + reason |
| GET/POST | /api/admin/messages… | staff | 审核/站长回复 |

**变更既有接口**：GET /api/posts 增 cover/column_id/uid/author；comments 增 parent_id/likes/thanks/can_del/avatar/nickname；POST /api/notify/read 的 id=0 语义废弃（走 read-all）；GET /api/notify 停止二次 parse 并增 anchor；DELETE /api/admin/uploads/:name 修点号清洗；GET /api/me 增 nickname/avatar/sign。

## 4. 关键时序

### 4.1 @提及通知扇出
评论提交 → guard+moderation+lim → INSERT comments → mention.extract（≤5 去重排除自己）→ 查 users → 每人 notify('mention',{anchor:'c'+cid}) → user_prefs.email_notify=1 才 fanoutEmail → 前端点击跳 `#/p/:id?c=:cid` 锚点高亮。

### 4.2 修订保存与回滚
保存 → UPDATE posts → snapshot(rev=MAX+1) → 超 50 删最旧；回滚 rev=N → 先 snapshot 当前态 → UPDATE posts=快照 N。

### 4.3 封禁/禁言拦截
guard 查 sess+users → banned=1 → 403「账号已被封禁：{reason}」（登录同口径）；mute_until=-1 或 >now → 403「禁言中：{到期}」；否则 next()。

## 5. 统一任务列表（T1–T12）

| ID | 任务名 | 优先级 | 规模 | 描述（涉及文件） | 依赖 | 负责人 | 验收标准（要点） |
|---|---|---|---|---|---|---|---|
| T1 | 部署与依赖一致性止血 | P0 | M | 清 pg* 残留；装 mysql2/pdfjs-dist；.env.example→DB_*；compose→mysql:8(utf8mb4)；README→MySQL 8；scripts/check-deps.mjs | - | 工程师 | `npm ci && npm start` 空库建 9 表打印 admin 密码；`npm ls` 无 pg；compose 可连 |
| T2 | 验证/重置与通知地基修复 | P0 | S | Bug-A use() 改 q() 判 affectedRows（:16,:47）；Bug-B 去二次 parse（:163）；POST /api/notify/read-all + index.html:40 改调 | T1 | 工程师 | 注册→验证→登录通；reset 可改密旧会话失效；notify 不 500；全部已读 unread=0 |
| T3 | 安全加固与治理后端 | P0 | M | 附件删除修复（:263）；public/ 清理旧截图；security.js 安全头；LIKE 转义（:128-129）；sensitive_words+moderation+sw_action；users 治理列+guard.js+mute/ban API+登录拦截 | T1 | 工程师（架构师审） | 点号附件可删；`%` 不通配全表；敏感词按配置处置；禁言/封禁 403 文案含原因与到期 |
| T4 | 后端分层重构 | P1 | L | server.js→bootstrap ≤50 行；src/ 三层；37 API 契约不变 | T2,T3 | 架构师+工程师 | 37 旧 API 契约测试全绿；server.js ≤50 行 |
| T5 | 内容模型与分页 | P1 | L | DDL ②③④；改删=作者或 staff；署名；封面卡；专栏 #/c/:id+上下篇；两级回复+删自己评论；修订（50 上限，回滚前自备份）；分页兼容；/feed.xml+related | T4 | 工程师 | 非作者非 staff 改删 403；层级≤2；回滚正确；分页兼容；/feed.xml 可解析 |
| T6 | 通知与提及闭环 | P1 | M | payload anchor 契约；跳锚点；user_prefs 邮件偏好（默认关）；@提及下拉+扇出+mchip；**输入侧 ≤5 硬限制+toast** | T4 | 工程师 | 被提及者收信跳锚点；偏好开关生效；第 6 个被 UI 拒绝；chip→#/u/:name |
| T11 | 账号自助与个人空间 | P1 | M | 改密/改邮箱；头像（色块+可选上传）；昵称/签名；#/u/:name 主页三 Tab | T4 | 工程师 | 改密旧会话失效；改邮需验证；色块回退；Tab 数据一致；≤880px 横滑 |
| T7 | 后台编辑与管理闭环 | P1 | L | PDF 修好（onchange 提出嵌套、/vendor/pdfjs/）；草稿自动保存；品牌闭环；关于/友链后台；治理/敏感词/专栏/修订/留言板 UI | T3,T5 | 工程师 | PDF 10 页→Markdown；草稿刷新不丢；改站点名全站生效；禁言 7 天用户端可见提示 |
| T8 | 前端渲染与阅读体验 | P1 | L | md() 管线增强+vendor 三件套（mermaid 懒加载）；移动端搜索层/上图下文/触控 44px；#/about；SEO 动态 meta+/sitemap.xml（可选 GET /p/:id 注入 og）；TOC 高亮+进度条+抽屉；相关文章卡 | T5,T6 | 工程师（架构师审） | 三件套各 1 用例过；暗色仅用变量；手机可搜索；GET /p/1 含 og:title |
| T12 | 留言板与互动增强 | P1 | M | #/board 平铺+站长回复+先审后发；点赞/感谢（likes 表，切换式） | T3,T5 | 工程师 | 未登录不可留言；pending 仅作者/staff；回复挂留言下；点赞可取消 |
| T9 | 测试与质量 | P2 | M | tests/：API 契约、XSS 回归、moderation、guard、修订上限、分页兼容、提及上限 | T7,T8,T11,T12 | QA+工程师 | `node --test` 全绿；旧 API 形状 0 失败；XSS 全拦截 |
| T10 | 文档与部署 | P1 | S | README（MySQL 8、reset→verified 语义、/uploads 公开、邮件默认关、已知限制、刻意不做清单）；运维手册；上线清单 | T9 | 架构师+工程师 | 新人 15 分钟跑通；文档零矛盾 |

**Phase 划分**：Phase 0 止血 = T1→T2→T3；Phase 1 = T4→(T5∥T6∥T11)→(T7∥T8∥T12)；Phase 2 = T9→T10。

## 6. 依赖包 / vendor 清单

npm：express ^5.3（已有）、mysql2 ^3.11（T1 装）、nodemailer ^6.9（已有）、pdfjs-dist ^4.10（T1 装，仅供裁剪资产）；移除 pg 全家。
vendor（public/vendor/，官方 min 构建 + VERSION.txt）：hljs 11.9（BSD-3）、KaTeX 0.16 + fonts（MIT）、mermaid 10.9（MIT，懒加载）、pdfjs 4.x legacy（Apache-2.0）。

## 7. 共享知识（跨文件约定）

1. 响应外形：`{ok:1,…}` / 裸资源 / 错误 `{err}`+4xx/5xx；分页 `?page&size`→`{list,total,page,size}`；GET /api/posts 不带 page 保持裸数组
2. 时间：Unix 秒（now()）；前端 D()
3. 权限：need/staff/boss；内容改删/删评/删留言/回滚=**作者或 staff**
4. 渲染管线：esc 永远第一步（§1.3 顺序）
5. 双主题：只用 CSS 变量，禁止写死颜色；active 态 `--ac-bg`
6. JSON 列：mysql2 自动解析，禁再 JSON.parse（Bug-B 教训）；写入 stringify 一次
7. DELETE/UPDATE 影响行数必须 q() 判 affectedRows，禁 q1()（Bug-A 教训）
8. 通知 payload：`{pid,title,by,body?,anchor?}`；type∈comment|audit|mention|like|reply|system；站内信必达，邮件按偏好
9. 邮件模板集中 src/services/mail.js；主题后缀 `· {site_name}`；无 SMTP 打控制台
10. 限频 throttle 固定窗口；key：cm:/men:/msg:/lg:ip:
11. 校验正则：NAME `/^[\p{L}\p{N}_]{2,20}$/u`、EMAIL 全站复用；@提及同字符集
12. 头像：空→色块（uid%5）；上传 ≤2MB→/uploads 公开
13. 迁移幂等；启动 SCHEMA 只 CREATE IF NOT EXISTS
14. 语义保留：reset→verified=1 文档化不改行为；uploads nosniff 保持并由 security.js 扩展

## 8. 待明确事项

**无。** 三条默认值已产品签核（修订 50 条/文；@提及 ≤5 输入侧硬限制+toast；RSS/og 修正验收 + GET /p/:id 注入 meta 可选增强入 T8）。已知限制（T10 文档化）：hash 路由下对非 JS 抓取器分享卡不完整（做了 /p/:id 注入则卡片基本可达、正文不承诺）。
