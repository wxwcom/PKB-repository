#!/usr/bin/env node
// 启动依赖自检（T1）：mysql2 必须可加载；PDF 导入走 public/vendor/pdfjs（浏览器端），改自检 vendor 文件存在
// 缺失时打印可读指引并 exit 1；由 npm start 前置调用
// P3-10：pdfjs-dist npm 包运行时未使用（PDF 解析在浏览器 vendor 内完成），已从 REQUIRED 移除，不再是启动硬门槛
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const REQUIRED=[
  {name:'mysql2',why:'MySQL 驱动，数据库访问必需'}
];
let bad=0;
for(const{name,why}of REQUIRED){
  try{await import(name);console.log(`✓ ${name} — ${why}`)}
  catch(e){bad++;console.error(`✗ ${name} 无法加载（${why}）\n  请在项目根目录执行: npm install\n  详细: ${e.message}`)}
}
// vendor 自检：后台 PDF 导入依赖浏览器端 pdfjs 构建（非 npm 包）
for(const f of['pdf.mjs','pdf.worker.mjs']){
  const p=path.join(ROOT,'public','vendor','pdfjs',f);
  if(fs.existsSync(p))console.log(`✓ vendor/pdfjs/${f} — PDF 导入（浏览器端提取）`);
  else{bad++;console.error(`✗ vendor/pdfjs/${f} 缺失（PDF 导入需要）\n  请恢复 public/vendor/pdfjs/ 目录`)}
}
if(bad){console.error('\n依赖自检未通过，已中止启动。');process.exit(1)}
console.log('依赖自检通过。');
