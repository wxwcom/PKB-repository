// 安全响应头中间件（T3/T4）：全局挂载
// uploads 静态目录原有的 nosniff 行为保留（arch §7-14 语义文档化）
const security=(req,res,next)=>{
  res.set('X-Content-Type-Options','nosniff');
  res.set('Referrer-Policy','strict-origin-when-cross-origin');
  res.set('X-Frame-Options','SAMEORIGIN');
  next();
};
module.exports=security;
