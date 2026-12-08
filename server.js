// 技术分享站后端 · bootstrap（T4 分层）：只做装配与启动，业务实现见 src/
// 顺序：config → pool/init(建表种子) → middlewares → routes → static → listen
const express=require('express'),fs=require('fs'),path=require('path');
const config=require('./src/config');
const security=require('./src/middlewares/security');
const session=require('./src/middlewares/session');
const authRoutes=require('./src/routes/auth');
const postRoutes=require('./src/routes/posts');
const notifyRoutes=require('./src/routes/notify');
const siteRoutes=require('./src/routes/site');
const adminRoutes=require('./src/routes/admin');
const feedRoutes=require('./src/routes/feed');
const messageRoutes=require('./src/routes/messages');
const{initSchema,seed,startCleanup}=require('./src/db/init');
const{refreshWords}=require('./src/services/moderation');
const{bad,isStaff}=require('./src/lib/util');
const UP=config.UPLOAD_DIR,PUB=config.PUBLIC_DIR;
fs.mkdirSync(UP,{recursive:true});
const app=express();
app.set('trust proxy',config.TRUST_PROXY);
app.use(security); // 全局安全响应头（uploads 的 nosniff 保留）
app.use('/uploads',express.static(UP,{index:false,dotfiles:'deny',setHeaders:(res,f)=>{
  if(!/\.(png|jpe?g|gif|webp|mp4|webm|mp3)$/i.test(f))res.attachment(path.basename(f).slice(9));res.set('X-Content-Type-Options','nosniff')}}));
// 后台入口服务端拦截（③ 双层拦截之服务端层）：未登录→登录壳（供管理员登录）；已登录非 staff→302 回前台
app.get(['/admin','/admin.html'],session,async(req,res)=>{
  if(req.u&&!isStaff(req.u))return res.redirect(302,'/');
  res.sendFile(path.join(PUB,'admin.html'))});
app.use(express.static(PUB,{extensions:['html']}));
app.use('/api',session);
app.use('/api',adminRoutes.upload); // 二进制上传必须在 express.json 之前
app.use(express.json({limit:'2mb'}));
app.use('/api',authRoutes);
app.use('/api',postRoutes);
app.use('/api',notifyRoutes);
app.use('/api',siteRoutes);
app.use('/api',messageRoutes);
app.use('/api',adminRoutes.router);
app.use('/',feedRoutes); // GET /feed.xml（RSS 2.0）
app.use('/api',(req,res)=>bad(res,'接口不存在',404));
app.use((e,req,res,next)=>{console.error(e.message);const c=e.code=='ER_BAD_NULL_ERROR'||e.code=='ER_TRUNCATED_WRONG_VALUE';bad(res,c?'参数错误':'服务器错误',c?400:500)});
(async()=>{
  await initSchema();
  await refreshWords(); // 敏感词缓存预热
  await seed(); // 空库：建 admin（打印密码）与示例文章
  startCleanup(); // 定时清理 throttle/tokens/sess
  app.listen(config.PORT,()=>console.log(`前台 ${config.BASE_URL}    后台 ${config.BASE_URL}/admin`));
})().catch(e=>{console.error('启动失败（请检查 DB_HOST/DB_USER/DB_PASSWORD 与 MySQL 是否已启动）：',e.message);process.exit(1)});
