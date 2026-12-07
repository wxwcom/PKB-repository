// schema.sql 语句解析（P0 修复）：先剥 `--` 行注释再按 `;` 切段
// 保证以注释开头的段（如 users 建表段）不会被 startsWith('CREATE') 过滤丢弃
const parseSchema=sql=>String(sql==null?'':sql)
  .replace(/^\s*--.*$/gm,'')
  .split(';')
  .map(s=>s.trim())
  .filter(s=>s.startsWith('CREATE'));
module.exports={parseSchema};
