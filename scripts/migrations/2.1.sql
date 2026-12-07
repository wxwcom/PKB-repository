-- ============================================================
-- 技术分享站 v2.1 迁移脚本（MySQL 8 · 幂等）
-- 执行：mysql -h127.0.0.1 -utech -pchange_me techshare < scripts/migrations/2.1.sql
-- 前提：先 npm start 建库建表（本脚本对既有 users/posts/comments 做 ALTER）。
-- 约定：每段独立幂等——CREATE TABLE IF NOT EXISTS；
--       ALTER 前查 information_schema（columns / statistics / table_constraints）；
--       可重复执行、可中断后重跑。
-- ============================================================

-- ============ ① 用户扩展：昵称/头像/签名 + 治理列 ============
SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='nickname')=0,
  'ALTER TABLE users ADD COLUMN nickname VARCHAR(32) NOT NULL DEFAULT '''' AFTER name', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='avatar')=0,
  'ALTER TABLE users ADD COLUMN avatar VARCHAR(255) NOT NULL DEFAULT '''' AFTER nickname', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='sign')=0,
  'ALTER TABLE users ADD COLUMN sign VARCHAR(200) NOT NULL DEFAULT '''' AFTER avatar', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='mute_until')=0,
  'ALTER TABLE users ADD COLUMN mute_until BIGINT NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='banned')=0,
  'ALTER TABLE users ADD COLUMN banned TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='ban_reason')=0,
  'ALTER TABLE users ADD COLUMN ban_reason VARCHAR(200) NOT NULL DEFAULT ''''', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- ============ ② 专栏 + 文章扩展 ============
CREATE TABLE IF NOT EXISTS columns(
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(60) NOT NULL,
  intro VARCHAR(400) NOT NULL DEFAULT '', sort INT NOT NULL DEFAULT 0, ts BIGINT);

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='posts' AND column_name='uid')=0,
  'ALTER TABLE posts ADD COLUMN uid INT NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='posts' AND column_name='cover')=0,
  'ALTER TABLE posts ADD COLUMN cover VARCHAR(255) NOT NULL DEFAULT ''''', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='posts' AND column_name='column_id')=0,
  'ALTER TABLE posts ADD COLUMN column_id INT DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='posts' AND index_name='posts_uid')=0,
  'ALTER TABLE posts ADD KEY posts_uid(uid)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='posts' AND index_name='posts_col')=0,
  'ALTER TABLE posts ADD KEY posts_col(column_id)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema=DATABASE() AND table_name='posts' AND constraint_name='fk_p_u')=0,
  'ALTER TABLE posts ADD CONSTRAINT fk_p_u FOREIGN KEY(uid) REFERENCES users(id)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema=DATABASE() AND table_name='posts' AND constraint_name='fk_p_col')=0,
  'ALTER TABLE posts ADD CONSTRAINT fk_p_col FOREIGN KEY(column_id) REFERENCES columns(id) ON DELETE SET NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- ============ ③ 评论两级 + 计数 ============
SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='comments' AND column_name='parent_id')=0,
  'ALTER TABLE comments ADD COLUMN parent_id INT DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='comments' AND column_name='likes')=0,
  'ALTER TABLE comments ADD COLUMN likes INT NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='comments' AND column_name='thanks')=0,
  'ALTER TABLE comments ADD COLUMN thanks INT NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='comments' AND index_name='cmts_parent')=0,
  'ALTER TABLE comments ADD KEY cmts_parent(parent_id)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema=DATABASE() AND table_name='comments' AND constraint_name='fk_c_par')=0,
  'ALTER TABLE comments ADD CONSTRAINT fk_c_par FOREIGN KEY(parent_id) REFERENCES comments(id) ON DELETE CASCADE', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- ============ ④ 修订全量快照 ============
CREATE TABLE IF NOT EXISTS post_revisions(
  id INT AUTO_INCREMENT PRIMARY KEY,
  pid INT NOT NULL, rev INT NOT NULL,
  title VARCHAR(160) NOT NULL, tags VARCHAR(255) NOT NULL DEFAULT '',
  summary VARCHAR(400) NOT NULL DEFAULT '', body MEDIUMTEXT NOT NULL,
  uid INT NOT NULL, ts BIGINT,
  UNIQUE KEY uniq_rev(pid,rev),
  CONSTRAINT fk_r_p FOREIGN KEY(pid) REFERENCES posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_r_u FOREIGN KEY(uid) REFERENCES users(id));

-- ============ ⑤ 点赞/感谢 ============
CREATE TABLE IF NOT EXISTS likes(
  uid INT NOT NULL, cid INT NOT NULL, kind VARCHAR(8) NOT NULL, ts BIGINT,
  PRIMARY KEY(uid,cid,kind),
  CONSTRAINT fk_l_u FOREIGN KEY(uid) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_l_c FOREIGN KEY(cid) REFERENCES comments(id) ON DELETE CASCADE);

-- ============ ⑥ 留言板 ============
CREATE TABLE IF NOT EXISTS messages(
  id INT AUTO_INCREMENT PRIMARY KEY,
  uid INT NOT NULL, body VARCHAR(1000) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending', ts BIGINT,
  reply_body VARCHAR(1000) NOT NULL DEFAULT '', reply_uid INT DEFAULT NULL, reply_ts BIGINT,
  KEY msg_ts(ts), KEY msg_uid(uid,status),
  CONSTRAINT fk_m_u FOREIGN KEY(uid) REFERENCES users(id) ON DELETE CASCADE);

-- ============ ⑦ 友链 ============
CREATE TABLE IF NOT EXISTS links(
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL, url VARCHAR(255) NOT NULL,
  intro VARCHAR(200) NOT NULL DEFAULT '', sort INT NOT NULL DEFAULT 0, ts BIGINT);

-- ============ ⑧ 邮件偏好 ============
CREATE TABLE IF NOT EXISTS user_prefs(
  uid INT PRIMARY KEY, email_notify TINYINT(1) NOT NULL DEFAULT 0,
  CONSTRAINT fk_up_u FOREIGN KEY(uid) REFERENCES users(id) ON DELETE CASCADE);

-- ============ ⑨ 敏感词 ============
CREATE TABLE IF NOT EXISTS sensitive_words(
  id INT AUTO_INCREMENT PRIMARY KEY, word VARCHAR(64) NOT NULL, UNIQUE KEY uniq_word(word));
INSERT IGNORE INTO settings(k,v) VALUES('sw_action','reject');
