# 运维手册（docs/ops.md）

面向部署与日常运维：上线清单、Nginx 反代、常驻进程、SMTP 配置、迁移与回滚、备份恢复、故障排查。应用本身说明见根目录 `README.md`。

## 1. 部署上线清单

按顺序过一遍，全部打勾即可对外：

1. **环境**：Node 20.6+、MySQL 8（utf8mb4）、反代（Nginx/Caddy）+ HTTPS 证书。
2. **配置**：`cp .env.example .env` 并至少修改：
   - `BASE_URL=https://你的域名`（邮件链接 / RSS / sitemap / og 都用它，必须是对外地址）
   - `DB_*` 五项指向生产库
   - `ADMIN_PASSWORD=` 设定固定站长初始密码（不设则每次空库启动随机打印）
   - `ADMIN_EMAIL=` 设为真实邮箱（站长找回密码用）
   - `TRUST_PROXY=1`（在反代后必设，否则防暴力破解拿不到真实 IP）
3. **数据库**：`CREATE DATABASE techshare DEFAULT CHARSET utf8mb4;`（或 docker compose 起库）。
4. **迁移**（仅旧库需要）：`mysql … < scripts/migrations/2.1.sql`（幂等，见 §4）。
5. **依赖与启动**：`npm install && npm start`（内置 check-deps 自检，缺依赖会拒绝启动）。
6. **常驻**：pm2 或 systemd（见 §2），确认进程崩溃自动拉起。
7. **反代**：Nginx 转发到 `PORT`（默认 8080），务必设 `client_max_body_size`（见 §2 示例）。
8. **邮件**：配置 SMTP 并在后台「邮件配置」发一封测试邮件（见 §3）。
9. **验证**：注册 → 控制台/邮箱拿验证链接 → 登录 → 发文 → 上传附件 → 后台审核走一遍。
10. **备份**：立即做一次全量备份（见 §5），并配置定时任务。

## 2. Nginx 反代与常驻进程

### Nginx 示例（HTTPS）

```nginx
server {
    listen 443 ssl http2;
    server_name example.com;

    ssl_certificate     /etc/ssl/certs/example.com.pem;
    ssl_certificate_key /etc/ssl/private/example.com.key;

    # 附件上限与 MAX_UPLOAD_MB 对齐（默认 2048MB → 2g）
    client_max_body_size 2g;

    location / {
        proxy_pass http://127.0.0.1:8080;    # 与 .env 的 PORT 一致
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
server {
    listen 80;
    server_name example.com;
    return 301 https://$host$request_uri;
}
```

**TRUST_PROXY=1 说明**：不设时应用取 TCP 直连 IP，反代后所有人共享 127.0.0.1，防暴力破解（登录 5 次锁定等）会误伤全部用户或失效；设 `TRUST_PROXY=1` 后应用信任 `X-Forwarded-For` 头，按真实 IP 限流。**仅在可信反代后开启**，直连公网开启有伪造头风险。

### pm2 常驻

```bash
npm install -g pm2
pm2 start server.js --name techshare -- --env-file=.env   # 或用 npm start 包装脚本
# 更简单：pm2 start npm --name techshare -- start         （走 npm start，含 check-deps）
pm2 save && pm2 startup        # 开机自启
pm2 logs techshare             # 看启动日志（含 admin 初始密码）
```

### systemd 常驻

```ini
# /etc/systemd/system/techshare.service
[Unit]
Description=Tech Share Site
After=network.target mysql.service

[Service]
Type=simple
User=www
WorkingDirectory=/opt/tech-share-site
ExecStart=/usr/bin/node --env-file=.env server.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload && systemctl enable --now techshare
journalctl -u techshare -f    # 看日志
```

## 3. SMTP 配置指南

未配置 SMTP 时，验证/重置邮件**内容打印在控制台**（本地调试可用，生产必须配 SMTP，否则用户收不到验证邮件）。

### QQ 邮箱

1. 网页版邮箱 → 设置 → 账号 → 开启 **SMTP 服务**，生成**授权码**（不是登录密码）。
2. `.env` 填写：
   ```
   SMTP_HOST=smtp.qq.com
   SMTP_PORT=465
   SMTP_USER=你的邮箱@qq.com
   SMTP_PASS=授权码
   SMTP_FROM="技术分享站 <你的邮箱@qq.com>"
   ```
3. 重启服务后，后台 →「邮件配置」→「发测试邮件」验证连通。

### 163 邮箱

同上，`SMTP_HOST=smtp.163.com`，`SMTP_PORT=465`，使用 SMTP 授权码。

后台「邮件配置」页可在线改 SMTP 并发测试邮件（保存后立即生效，无需重启）。**密码留空表示不修改**。

## 4. 迁移执行顺序与回滚注意

- 迁移脚本：`scripts/migrations/2.1.sql`（幂等：CREATE TABLE IF NOT EXISTS + ALTER 前查 information_schema，可重复执行、可中断重跑）。
- **执行顺序**：`schema.sql`（启动自动）与 `2.1.sql`（手动）互补——先启动建表或先跑迁移均可，不冲突。旧库升级推荐：**备份 → 跑迁移 → 启动新版**。
- **无自动 down 脚本**：回滚只能靠备份恢复（§5）。迁移前务必先 `mysqldump`。
- 迁移内容概览：users 扩展（昵称/头像/签名/治理列）、columns/posts/likes/messages/links 新表、comments 两级与计数、post_revisions、user_prefs、sensitive_words。

## 5. 备份 / 恢复 / 演练

### 备份（建议每日定时）

```bash
#!/bin/bash
# backup.sh —— crontab: 0 3 * * * /opt/tech-share-site/backup.sh
set -e
DIR=/var/backups/techshare
mkdir -p "$DIR"
STAMP=$(date +%F_%H%M)
mysqldump -h127.0.0.1 -utech -p'change_me' --single-transaction techshare > "$DIR/db-$STAMP.sql"
tar czf "$DIR/uploads-$STAMP.tgz" -C /opt/tech-share-site uploads
# 保留最近 30 份
ls -1t "$DIR"/db-*.sql | tail -n +31 | xargs -r rm -f
ls -1t "$DIR"/uploads-*.tgz | tail -n +31 | xargs -r rm -f
```

### 恢复

```bash
mysql -h127.0.0.1 -utech -p'change_me' techshare < db-2025-01-01_0300.sql
tar xzf uploads-2025-01-01_0300.tgz -C /opt/tech-share-site
# 重启应用
systemctl restart techshare   # 或 pm2 restart techshare
```

### 恢复演练（每季度一次）

1. 在测试机建空库，导入最近一次备份。
2. `BASE_URL` 改为测试地址、临时库配置启动应用。
3. 抽查：登录、文章正文、图片/附件链接、评论、留言各一项。
4. 记录演练耗时与问题，更新本手册。

## 6. 常见故障排查

| 现象 | 排查点 |
| --- | --- |
| 启动即退出，提示依赖缺失 | `npm install` 重装；`node scripts/check-deps.mjs` 单独跑一遍看缺什么（mysql2 / pdfjs-dist 是硬依赖） |
| 启动失败「请检查 DB_HOST/DB_USER/DB_PASSWORD 与 MySQL 是否已启动」 | ① MySQL 是否已启动 ② `.env` 的 DB_* 与实际账号是否一致 ③ 库是否存在且 utf8mb4 ④ 主机/端口连通性 |
| 首页接口 500 | `journalctl -u techshare -n 50` 看 SQL 报错；常见为旧库未跑迁移（缺列/缺表）→ 执行 `2.1.sql` |
| 邮件收不到 | ① 看控制台是否在打印邮件内容（= 未配置 SMTP）② SMTP 授权码是否正确/是否开启了 SMTP ③ 后台「邮件配置」→「发测试邮件」看报错 ④ 检查垃圾箱 ⑤ 发件人 `SMTP_FROM` 域名与账号一致性（QQ/163 对伪造发件人拒信） |
| 登录提示「尝试次数过多」 | 同 IP/账号 15 分钟限频生效；等窗口过期，或重启 MySQL 中 `DELETE FROM throttle`（清空限流计数） |
| 反代后所有人被锁 | 未设 `TRUST_PROXY=1`，全站共享反代 IP 限流 → 设上并重启 |
| 上传大文件 413/失败 | Nginx `client_max_body_size`（需 ≥ MAX_UPLOAD_MB）；应用侧 `MAX_UPLOAD_MB` 上限 |
| 验证/重置链接点开 400 | 一次性令牌已消费或过期（30 分钟/24 小时）→ 重新申请；检查 `BASE_URL` 是否与访问域名一致 |
| 前台样式/公式/代码高亮异常 | `public/vendor/` 是否完整（hljs/katex/mermaid 各目录含 VERSION.txt）；硬刷新清缓存 |
| 磁盘涨得快 | `uploads/` 与 MySQL 数据目录；定期清理附件（后台附件管理）与 binlog |

## 7. 常用命令速查

```bash
npm start                                  # 自检依赖 + 启动
npm test                                   # 全量测试（无 MySQL 时 API 用例自动 skip）
node scripts/check-deps.mjs                # 只跑依赖自检
mysql … < scripts/migrations/2.1.sql       # 执行/重跑迁移（幂等）
mysqldump -h127.0.0.1 -utech -pchange_me techshare > backup.sql
```
