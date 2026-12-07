// 安全响应头中间件（T3/T4）：全局挂载
// uploads 静态目录原有的 nosniff 行为保留（arch §7-14 语义文档化）
// P2-5 CSP 纵深防御（enforcing）：
// - object-src 'none' / base-uri 'self' / frame-ancestors 'self' 立即生效
// - script-src 含 'unsafe-inline' 是已知缺口（admin.js 模板仍有 onclick 内联事件），属技术债；
//   待内联事件全部迁移到 addEventListener 后可收紧为 script-src 'self'（届时会挡掉一切注入脚本）
// - img/media 允许 https: 是因为文章 Markdown 可内嵌外链图片/视频，不能误伤内容渲染
const security=(req,res,next)=>{
  res.set('X-Content-Type-Options','nosniff');
  res.set('Referrer-Policy','strict-origin-when-cross-origin');
  res.set('X-Frame-Options','SAMEORIGIN');
  res.set('Content-Security-Policy',
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; "+
    "script-src 'self' 'unsafe-inline'; worker-src 'self' blob:; child-src 'self' blob:; style-src 'self' 'unsafe-inline'; "+
    "img-src 'self' data: blob: https:; media-src 'self' https: blob:; font-src 'self' data:; connect-src 'self'");
  next();
};
module.exports=security;
