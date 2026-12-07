#!/usr/bin/env node
// 启动依赖自检（T1）：mysql2 / pdfjs-dist 必须可加载
// 缺失时打印可读指引并 exit 1；由 npm start 前置调用
const REQUIRED=[
  {name:'mysql2',why:'MySQL 驱动，数据库访问必需'},
  {name:'pdfjs-dist',why:'PDF 文本提取，后台 PDF 导入必需'}
];
let bad=0;
for(const{name,why}of REQUIRED){
  try{await import(name);console.log(`✓ ${name} — ${why}`)}
  catch(e){bad++;console.error(`✗ ${name} 无法加载（${why}）\n  请在项目根目录执行: npm install\n  详细: ${e.message}`)}
}
if(bad){console.error('\n依赖自检未通过，已中止启动。');process.exit(1)}
console.log('依赖自检通过。');
