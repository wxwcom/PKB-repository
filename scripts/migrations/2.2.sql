-- ============================================================
-- 技术分享站 v2.2 迁移脚本（MySQL 8 · 幂等）
-- 执行：mysql -h127.0.0.1 -utech -pchange_me techshare < scripts/migrations/2.2.sql
-- 内容：users 表「我的主页」自定义列（bio / banner / links / skills）
-- 约定：与 2.1.sql 同口径——ALTER 前查 information_schema.columns，可重复执行、可中断重跑。
-- ============================================================

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='bio')=0,
  'ALTER TABLE users ADD COLUMN bio TEXT AFTER sign', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='banner')=0,
  'ALTER TABLE users ADD COLUMN banner VARCHAR(255) NOT NULL DEFAULT '''' AFTER bio', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='links')=0,
  'ALTER TABLE users ADD COLUMN links VARCHAR(1200) NOT NULL DEFAULT '''' AFTER banner', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s := IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='skills')=0,
  'ALTER TABLE users ADD COLUMN skills VARCHAR(300) NOT NULL DEFAULT '''' AFTER links', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
