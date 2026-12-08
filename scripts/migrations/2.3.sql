-- ============================================================
-- 技术分享站 v2.3 迁移脚本（MySQL 8 · 幂等）
-- 执行：mysql -h127.0.0.1 -utech -pchange_me techshare < scripts/migrations/2.3.sql
-- 内容：① users 表主页自定义二期列（精选/公告/主题色/动态开关/分享卡片/相册/留言开关）
--       ② home_msgs 主页留言表（⑧ 留言板开关的数据载体，无审核：本人页主与发帖人可删）
-- 约定：与 2.1/2.2.sql 同口径——ALTER 前查 information_schema.columns，可重复执行、可中断重跑。
-- ============================================================

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='featured')=0,
  'ALTER TABLE users ADD COLUMN featured VARCHAR(500) NOT NULL DEFAULT '''' AFTER skills', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='notice')=0,
  'ALTER TABLE users ADD COLUMN notice TEXT AFTER featured', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='theme')=0,
  'ALTER TABLE users ADD COLUMN theme VARCHAR(16) NOT NULL DEFAULT '''' AFTER notice', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='show_activity')=0,
  'ALTER TABLE users ADD COLUMN show_activity TINYINT(1) NOT NULL DEFAULT 1 AFTER theme', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='share_title')=0,
  'ALTER TABLE users ADD COLUMN share_title VARCHAR(100) NOT NULL DEFAULT '''' AFTER show_activity', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='share_desc')=0,
  'ALTER TABLE users ADD COLUMN share_desc VARCHAR(200) NOT NULL DEFAULT '''' AFTER share_title', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='gallery')=0,
  'ALTER TABLE users ADD COLUMN gallery VARCHAR(2000) NOT NULL DEFAULT '''' AFTER share_desc', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='allow_msg')=0,
  'ALTER TABLE users ADD COLUMN allow_msg TINYINT(1) NOT NULL DEFAULT 1 AFTER gallery', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- 主页留言表（⑧）：to_uid=主页主人，uid=留言人；无审核，页主可删任意条、留言人删自己
CREATE TABLE IF NOT EXISTS home_msgs(
  id INT AUTO_INCREMENT PRIMARY KEY,
  to_uid INT NOT NULL,
  uid INT NOT NULL,
  body VARCHAR(1000) NOT NULL,
  ts BIGINT,
  KEY hm_to(to_uid,id),
  CONSTRAINT fk_hm_u FOREIGN KEY(uid) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_hm_t FOREIGN KEY(to_uid) REFERENCES users(id) ON DELETE CASCADE
);
