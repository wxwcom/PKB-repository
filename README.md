# 技术分享站 v2.1

个人博客起步、面向多作者的技术分享站。原生前端（无构建步骤）+ Express 5 + MySQL 8，单进程即可跑通，适合个人与小团队自部署。

## 功能总览

- **账号**：注册（邮箱验证可开关）、登录/登出、忘记密码（一次性链接，30 分钟有效）、自助改密（清其他会话；后台「账号」页亦可改密）、自助改邮箱（验证通过才替换）、昵称/头像/签名、个人主页 `#/u/:name` 可自定义（封面横幅 / Markdown 简介公告 / 兴趣技能标签 / 自定义链接，仅本人可编辑）
- **文章**：Markdown 编辑器（双栏实时预览）、封面、标签、摘要、草稿、置顶、专栏（分页 + 上下篇）、修订历史（每次保存全量快照，最多 50 条，可回滚）、PDF 导入（提取纯文本）、.md 导入、附件/图片/视频上传
- **评论**：两级回复（回复的回复归并到一级）、@提及（下拉候选、每人每条最多 5 个）、点赞/感谢（切换式）、删除（本人或 staff）、敏感词两态处置（拒绝 / 转待审）、先审后发
- **互动**：收藏、通知（评论/回复/提及/审核/系统，点击带锚点跳转）、留言板（先审后发 + 站长回复）、友情链接、关于我页面、相关文章推荐、RSS 订阅 `/feed.xml`、站点地图 `/sitemap.xml`
- **后台 `/admin`**：仪表盘、文章管理、评论审核、留言审核、附件管理、专栏管理、敏感词管理、成员治理（角色/禁言档位/封禁）、站点设置（名称/Logo/页脚/赞赏码/关于我/友链）、邮件配置（SMTP 测试邮件）
- **渲染**：代码高亮（highlight.js 双主题）、公式（KaTeX）、图表（mermaid，懒加载）、目录（TOC 高亮 + 移动端抽屉）、阅读进度条、明暗双主题、移动端适配（触控目标 ≥44px）

## 技术栈与架构

| 层 | 选型 |
| --- | --- |
| 运行时 | Node.js 20.6+ |
| Web 框架 | Express 5 |
| 数据库 | MySQL 8（utf8mb4） |
| 邮件 | nodemailer（SMTP） |
| 前端 | 原生 HTML/CSS/JS + hash 路由 SPA，无构建步骤 |
| 渲染资产 | `public/vendor/`：highlight.js 11.9 · KaTeX 0.16.11 · mermaid 10.9 · pdf.js 4.10（均为静态资产，不入 package.json） |

源码分层（业务逻辑全部在 `src/`，`server.js` 只做装配启动，≤50 行）：

```
server.js            # bootstrap：config → 建表种子 → 中间件 → 路由 → 静态 → listen
src/
  config.js          # 环境变量集中解析（进程 env 只在此处读取）
  lib/util.js        # 共享工具（校验/哈希/权限/likeEsc 等）
  db/
    pool.js          # mysql2 连接池 + q()/q1() 语义化封装
    schema.sql       # 新库直建 DDL（幂等）
    init.js          # 启动建表 + 空库种子 + 定时清理
    repos/           # SQL 全部收口在此层（每表一文件）
  middlewares/       # security / session / auth / guard / limit
  services/          # mail / notify / moderation / mention
  routes/            # auth / posts / notify / site / admin / messages / feed
public/              # 前台 index.html + app.js + lib.js + app.css
                     # 后台 admin.html + admin.js；vendor/ 渲染资产
scripts/             # check-deps.mjs（启动依赖自检）+ migrations/2.1.sql
tests/               # phase0 静态回归 + phase0/1/2 API 回归（无 MySQL 自动 skip）
```

分层约束：**routes 不写 SQL，SQL 只在 repos**；写语句必须用 `q()` 并以 `affectedRows` 判定；XSS 全链路 `esc()` 先行；双主题 CSS 只用变量、禁写死颜色。

## 快速开始（约 15 分钟）

前提：Node 20.6+、MySQL 8（或 Docker）。

```bash
# 1. 准备配置（DB_* 与下一步的 MySQL 账号对齐；默认 tech/change_me/techshare）
cp .env.example .env

# 2. 起 MySQL 8（二选一）
docker compose up -d        # 方式 A：Docker，账号密码与 .env.example 默认值一致
# 或准备本地 MySQL 8，建库：CREATE DATABASE techshare DEFAULT CHARSET utf8mb4;

# 3. 安装依赖并启动（自动 check-deps → 启动建表 → 空库种子 → 打印 admin 初始密码）
npm install
npm start

# 4. 打开
#    前台  http://localhost:8080/
#    后台  http://localhost:8080/admin   （账号 admin，密码见第 3 步控制台输出）
```

未配置 SMTP 时，验证/重置邮件内容直接打印在控制台（本地调试足够）。正式使用请配置 SMTP（见 `docs/ops.md`）。

## 升级迁移（旧库 → v2.1 结构）

已有数据库升级请执行迁移脚本（幂等，可重复执行，中断可重跑）：

```bash
mysql -h127.0.0.1 -utech -pchange_me techshare < scripts/migrations/2.1.sql
```

执行顺序：**先启动建表或先跑迁移均可**——迁移脚本对既有表做增量 ALTER 并补新表，`schema.sql` 只建不存在的表，两者不冲突、重复执行无害。建议顺序：备份 → 迁移 → 启动新版。

## 配置参考（.env 全变量）

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | 8080 | 监听端口 |
| `BASE_URL` | `http://localhost:$PORT` | 对外地址（邮件链接、RSS、sitemap、og 用），上线必须改为 `https://你的域名` |
| `DB_HOST` | localhost | MySQL 主机 |
| `DB_PORT` | 3306 | MySQL 端口 |
| `DB_USER` | tech | MySQL 用户 |
| `DB_PASSWORD` | change_me | MySQL 密码 |
| `DB_NAME` | techshare | 数据库名 |
| `ADMIN_EMAIL` | admin@localhost | 站长邮箱（找回密码用；也可上线后 `UPDATE users SET email=… WHERE name='admin'`） |
| `ADMIN_PASSWORD` | 空（首次启动随机生成并打印） | 站长密码。**空库首启**=初始密码；**非空时每次启动重置 admin 密码为该值**（.env 更新/找回通道）。自助改密后请移除该变量，否则下次重启会覆盖 |
| `SMTP_HOST` | 空 | SMTP 服务器（如 smtp.qq.com）；不填则邮件只打印控制台 |
| `SMTP_PORT` | 465 | SMTP 端口 |
| `SMTP_USER` | 空 | SMTP 账号 |
| `SMTP_PASS` | 空 | SMTP 密码/授权码 |
| `SMTP_FROM` | 同 `SMTP_USER` | 发件人显示，如 `技术分享站 <you@qq.com>` |
| `TRUST_PROXY` | 关 | 放在 Nginx 等反代后设为 `1`，否则防暴力破解拿不到真实 IP |
| `REQUIRE_VERIFY` | 开（设 `0` 关闭） | 注册是否必须邮箱验证后才能登录 |
| `MAX_UPLOAD_MB` | 2048 | 单文件上传上限（MB） |

## 语义与假设（刻意保留，文档化）

1. **reset 成功 → `verified=1`**：重置密码链接本身就是邮箱所有权证明，重置成功即视为已验证（历史行为，刻意保留）。
2. **`/uploads` 公开可访问、无防盗链**：用户上传存储区，拿到链接即可下载（刻意不做防盗链，见「刻意不做清单」）。
3. **邮件提醒默认关**：评论/提及等邮件通知按用户开关（`user_prefs.email_notify`，默认 0=不发），站内信通知不受影响。
4. **敏感词默认 reject**：命中直接 400；后台可切换为 `pending`（转待审）。策略保存在 settings，全站生效。

## 运行测试

```bash
npm test        # = node --test "tests/*.test.mjs"
```

- **无 MySQL 时**：`tests/phase0.static.test.mjs` 的静态断言正常执行（分层约束 / 契约清单 / 安全语义），全部 API 用例自动 skip 并提示启动方式。
- **有 MySQL + 服务在线时**：`tests/phase0.api.test.mjs`（9 例）、`tests/phase1.api.test.mjs`（13 例）、`tests/phase2.api.test.mjs`（5 例）一并执行；其中治理/配置类用例需设置 `ADMIN_PASSWORD` 环境变量，否则跳过。
- 当前契约口径：**80 条 API 路由**（含 `/feed.xml`、`/sitemap.xml`、`/p/:id`），由 phase0 静态测试逐条锁定。

## 备份与恢复

```bash
# 备份（数据库 + 上传文件）
mysqldump -h127.0.0.1 -utech -pchange_me techshare > backup-$(date +%F).sql
tar czf uploads-$(date +%F).tgz uploads/

# 恢复
mysql -h127.0.0.1 -utech -pchange_me techshare < backup-2025-01-01.sql
tar xzf uploads-2025-01-01.tgz
```

详细运维（Nginx 反代、pm2/systemd、SMTP 配置、故障排查、迁移回滚注意）见 **`docs/ops.md`**。

## 已知限制（如实）

- hash 路由下，RSS/og 对**非 JS 抓取器**的正文不完整：`GET /p/:id` 已服务端注入 og 标签（分享卡片基本可达），但正文不承诺对抓取器完整呈现。
- staff 在 `#/board` 公开列表看不到他人的 rejected 留言（管理面板 `/admin` 可查全部）。
- 草稿自动保存存 localStorage，按文章分键，**跨设备不同步**。
- KaTeX 仅支持界定符内侧无空格的 `$…$` / `$$…$$` 写法（`$ x $` 不会识别）。
- PDF 导入提取纯文本，**丢样式丢图**（决策冻结）。
- **JSON 请求体上限 2MB**（`express.json`）：超长文章正文保存会返回 413。单篇建议 ≤2MB；超长内容可拆分或后续按路由放宽。
- CSP 已启用（`object-src 'none'`/`base-uri 'self'`/`frame-ancestors` 等立即生效），但 `script-src` 暂含 `'unsafe-inline'`（后台模板仍有内联 `onclick`），属已知纵深防御缺口，待内联事件迁移后收紧。

## 刻意不做清单（决策冻结）

- 积分 / 等级体系
- 后台移动适配
- 附件防盗链
- SQLite → MySQL 迁移工具（历史说明：旧版 SQLite 数据不迁移）
- 专栏期数 / 独立封面
- 点赞 / 感谢的通知（like 类通知本期未做）
