// 后台管理路由（T4）：/api/admin/*
// upload：二进制流式上传，必须在 express.json 之前挂载（server.js 保证顺序）
const express=require('express'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const{pipeline}=require('stream/promises');
const config=require('../config');
const{auth,staff,boss}=require('../middlewares/auth');
const{bad,str,pwd,now,hash,NAME,EMAIL,isStaff}=require('../lib/util');
const users=require('../db/repos/users');
const sess=require('../db/repos/sess');
const posts=require('../db/repos/posts');
const comments=require('../db/repos/comments');
const words=require('../db/repos/words');
const moderation=require('../db/repos/moderation');
const settings=require('../db/repos/settings');
const{notify}=require('../services/notify');
const{loadMailCfg,mail,resetSmtp}=require('../services/mail');
const{refreshWords}=require('../services/moderation');
const UP=config.UPLOAD_DIR;
const IMG_KEYS=['logo','wxpay','alipay'];
const imgKeyOk=k=>IMG_KEYS.includes(k);
// P2-6：删除 uploads 内旧文件（basename + resolve 包含性校验，与附件删除同口径；防 ../ 越目录）
const rmUpload=old=>{
  if(!old||!String(old).startsWith('/uploads/'))return;
  try{
    const nm=path.basename(decodeURIComponent(String(old).replace('/uploads/','')));
    const root=path.resolve(UP),fp=path.resolve(UP,nm);
    if(fp.startsWith(root+path.sep)&&fs.existsSync(fp))fs.rm(fp,()=>{});
  }catch(e){/* 静默：删旧图失败不影响主流程 */}
};

// ---- 二进制上传（json 之前） ----
const upload=express.Router();
upload.post('/admin/upload',staff,async(req,res)=>{
  const n=+req.headers['content-length']||0;if(!n||n>config.MAXUP)return bad(res,'文件为空或超过大小上限',413);
  const nm=str(req.query.name||'file').replace(/[^\p{L}\p{N}_.\-]/gu,'_').slice(-80),fn=crypto.randomBytes(4).toString('hex')+'_'+nm,fp=path.join(UP,fn);
  try{await pipeline(req,fs.createWriteStream(fp))}catch(e){fs.rm(fp,()=>{});throw e}
  const url='/uploads/'+encodeURIComponent(fn),img=/\.(png|jpe?g|gif|webp|svg|mp4|webm)$/i.test(nm);
  res.json({url,md:img?`![${nm}](${url})`:`[📎 ${nm}](${url})`})});
// T11 头像上传（≤2MB 图片，json 之前）
upload.post('/me/avatar',require('../middlewares/auth').auth,async(req,res)=>{
  const n=+req.headers['content-length']||0;if(!n||n>2*2**20)return bad(res,'头像需小于 2MB',413);
  const nm=str(req.query.name||'avatar.png'),ext=(nm.match(/\.(png|jpe?g|gif|webp)$/i)||['.png'])[0].toLowerCase();
  const fn='av_'+crypto.randomBytes(4).toString('hex')+ext,fp=path.join(UP,fn);
  try{await pipeline(req,fs.createWriteStream(fp))}catch(e){fs.rm(fp,()=>{});throw e}
  const url='/uploads/'+encodeURIComponent(fn);
  rmUpload(req.u.avatar); // P2-6：旧头像走包含性校验删除
  await users.setAvatar(url,req.u.id);
  res.json({ok:1,url})});
// 主页横幅上传（≤2MB 图片，与头像同口径；json 之前）——只存文件回 URL，落库由 /api/me/homepage 保存时统一写入
upload.post('/me/banner',require('../middlewares/auth').auth,async(req,res)=>{
  const n=+req.headers['content-length']||0;if(!n||n>2*2**20)return bad(res,'横幅需小于 2MB',413);
  const nm=str(req.query.name||'banner.png'),ext=(nm.match(/\.(png|jpe?g|gif|webp)$/i)||['.png'])[0].toLowerCase();
  const fn='bn_'+crypto.randomBytes(4).toString('hex')+ext,fp=path.join(UP,fn);
  try{await pipeline(req,fs.createWriteStream(fp))}catch(e){fs.rm(fp,()=>{});throw e}
  res.json({ok:1,url:'/uploads/'+encodeURIComponent(fn)})});
// ⑦ 相册上传（≤2MB 图片，与横幅同口径：只存文件回 URL，落库由 /api/me/homepage 保存时统一写入并 diff 回收旧图）
upload.post('/me/gallery',require('../middlewares/auth').auth,async(req,res)=>{
  const n=+req.headers['content-length']||0;if(!n||n>2*2**20)return bad(res,'相册图片需小于 2MB',413);
  const nm=str(req.query.name||'pic.png'),ext=(nm.match(/\.(png|jpe?g|gif|webp)$/i)||['.png'])[0].toLowerCase();
  const fn='gl_'+crypto.randomBytes(4).toString('hex')+ext,fp=path.join(UP,fn);
  try{await pipeline(req,fs.createWriteStream(fp))}catch(e){fs.rm(fp,()=>{});throw e}
  res.json({ok:1,url:'/uploads/'+encodeURIComponent(fn)})});

// ---- 其余后台接口 ----
const router=express.Router();
router.post('/admin/site',boss,async(req,res)=>{
  const d=req.body||{},W={'site_name':60,'site_desc':200,'site_foot':100};
  for(const[k,max]of Object.entries(W)){
    if(d[k]===undefined)continue;
    await settings.upsert(k,String(d[k]).trim().slice(0,max));
  }
  if(d.sw_action!==undefined)await settings.upsert('sw_action',d.sw_action==='pending'?'pending':'reject'); // 敏感词处置策略
  res.json({ok:1})});
router.post('/admin/smtp',boss,async(req,res)=>{ // SMTP 邮箱通知配置（后台可改）
  const d=req.body||{};
  for(const k of['smtp_host','smtp_port','smtp_user','smtp_pass','smtp_from']){
    if(d[k]===undefined)continue;
    await settings.upsert(k,String(d[k]).trim().slice(0,200));
  }
  resetSmtp(); // 重置缓存，下次发信重新加载
  res.json({ok:1})});
router.get('/admin/smtp',boss,async(req,res)=>{ // 返回配置（P3-5：密码只回「是否已设置」，不再回显前 2 位）
  const c={host:await settings.get('smtp_host'),port:await settings.get('smtp_port'),user:await settings.get('smtp_user'),from:await settings.get('smtp_from')};
  const p=await settings.get('smtp_pass');c.pass=p?'******':''; // 前端表单本就留空不回填，仅作「已设置」提示
  for(const k of Object.keys(c))if(!c[k])c[k]=config.SMTP[k]||'';
  res.json(c)});
router.post('/admin/smtp/test',boss,async(req,res)=>{ // 发测试邮件
  const c=await loadMailCfg();if(!c.host)return bad(res,'未配置 SMTP，请先填写');
  try{await mail(str(req.body?.to)||c.from,'测试邮件 · 技术分享站','<p>这是一封测试邮件，SMTP 配置成功 ✓</p>');res.json({ok:1})}
  catch(e){bad(res,'发送失败：'+e.message)}});
router.post('/admin/img/:key',boss,async(req,res)=>{
  const key=req.params.key;if(!imgKeyOk(key))return bad(res,'未知图片类型');
  const n=+req.headers['content-length']||0;if(!n||n>2*2**20)return bad(res,'图片文件需小于 2MB',413);
  const nm=str(req.query.name||key+'.png'),ext=(nm.match(/\.(png|jpe?g|gif|webp|svg)$/i)||['.png'])[0].toLowerCase();
  const fn=key+'_'+crypto.randomBytes(3).toString('hex')+ext,fp=path.join(UP,fn);
  try{await pipeline(req,fs.createWriteStream(fp))}catch(e){fs.rm(fp,()=>{});throw e}
  rmUpload(await settings.get(key)); // P2-6
  const url='/uploads/'+encodeURIComponent(fn),ts=now();
  await settings.upsert(key,url);
  await settings.upsert(key+'_ts',String(ts));
  res.json({ok:1,url:url+'?t='+ts})});
router.delete('/admin/img/:key',boss,async(req,res)=>{
  const key=req.params.key;if(!imgKeyOk(key))return bad(res,'未知图片类型');
  rmUpload(await settings.get(key)); // P2-6
  await settings.remove(key,key+'_ts');res.json({ok:1})});
// ---- PDF 导入：接收 PDF 存盘，前端用 pdf.js 提取文本后提交为 md ----
router.post('/admin/pdf',staff,async(req,res)=>{
  const n=+req.headers['content-length']||0;if(!n||n>config.MAXUP)return bad(res,'文件为空或超过大小上限',413);
  const nm=str(req.query.name||'doc.pdf').replace(/[^\p{L}\p{N}_.\-]/gu,'_').slice(-80);
  const fn='pdf_'+crypto.randomBytes(4).toString('hex')+'_'+nm,fp=path.join(UP,fn);
  try{await pipeline(req,fs.createWriteStream(fp))}catch(e){fs.rm(fp,()=>{});throw e}
  res.json({ok:1,url:'/uploads/'+encodeURIComponent(fn),name:nm})});
// ---- 仪表盘 ----
router.get('/admin/stats',staff,async(req,res)=>{ // 统计仪表盘
  const [postsStat,commentsStat,usersStat,today,hot,news]=await Promise.all([
    posts.stats(),comments.stats(),users.stats(now()-86400*7),posts.viewsToday(now()-86400),posts.hot(),posts.latest()]);
  res.json({posts:postsStat.n,pub:postsStat.pub,comments:commentsStat.n,pending:commentsStat.pending,users:usersStat.n,usersNew:usersStat.new,viewsToday:today.n,hot,new:news})});
// ---- 文章（创建=staff；改删/置顶=作者或 staff） ----
const revisions=require('../db/repos/revisions');
const columnsRepo=require('../db/repos/columns');
const linksRepo=require('../db/repos/links');
const messagesRepo=require('../db/repos/messages');
const snap=async pid=>{
  const p=await posts.getAny(pid);if(!p)return;
  const rev=await revisions.nextRev(pid);
  await revisions.create({pid,rev,title:p.title,tags:p.tags,summary:p.summary,body:p.body,uid:p.uid||1,ts:now()});
  const keep=+(await settings.get('rev_keep'))||50;
  await revisions.trimOld(pid,keep);
};
router.post('/admin/posts',auth,async(req,res)=>{ // 创建=staff（分支内校验）；编辑=作者或 staff
  const d=req.body||{},ti=str(d.title).slice(0,120);if(!ti)return bad(res,'请填写标题');
  const f={title:ti,tags:str(d.tags).split(/[,，\s]+/).filter(Boolean).join(','),summary:pwd(d.summary).slice(0,300),body:pwd(d.body),status:d.status=='draft'?'draft':'pub',pin:d.pin?1:0,
    cover:str(d.cover||'').slice(0,255),column_id:d.column_id?+d.column_id:null};
  if(d.id){
    const row=await posts.getAny(+d.id);
    if(!row)return bad(res,'文章不存在',404);
    if(row.uid!==req.u.id&&!isStaff(req.u))return bad(res,'无权限',403);
    await posts.update({...f,id:+d.id,upd:now()});
    await snap(+d.id); // 保存即全量快照
    res.json({ok:1,id:+d.id});
  } else {
    if(!isStaff(req.u))return bad(res,'无权限',403);
    const ins=await posts.create({...f,uid:req.u.id,ts:now(),upd:now()});
    await snap(ins.insertId);
    res.json({ok:1,id:ins.insertId});
  }});
router.delete('/admin/posts/:id',auth,async(req,res)=>{
  const row=await posts.getAny(+req.params.id);
  if(!row)return bad(res,'文章不存在',404);
  if(row.uid!==req.u.id&&!isStaff(req.u))return bad(res,'无权限',403);
  await posts.remove(+req.params.id);res.json({ok:1})});
router.post('/admin/posts/:id/pin',auth,async(req,res)=>{
  const row=await posts.getAny(+req.params.id);
  if(!row)return bad(res,'文章不存在',404);
  if(row.uid!==req.u.id&&!isStaff(req.u))return bad(res,'无权限',403);
  await posts.togglePin(+req.params.id);res.json({ok:1})});
// ---- 专栏 CRUD（boss） ----
router.get('/admin/columns',boss,async(req,res)=>res.json(await columnsRepo.listAll()));
router.post('/admin/columns',boss,async(req,res)=>{
  const name=str(req.body?.name).slice(0,60);if(!name)return bad(res,'请填写专栏名称');
  const ins=await columnsRepo.create({name,intro:str(req.body?.intro).slice(0,400),sort:+(req.body?.sort)||0,ts:now()});
  res.json({ok:1,id:ins.insertId})});
router.delete('/admin/columns/:id',boss,async(req,res)=>{
  const d=await columnsRepo.remove(+req.params.id);
  if(!d.affectedRows)return bad(res,'专栏不存在',404);res.json({ok:1})});
// ---- 评论审核 ----
router.get('/admin/comments',staff,async(req,res)=>res.json(await comments.listAdmin(str(req.query.status||'pending'))));
router.post('/admin/comments/:id',staff,async(req,res)=>{
  await comments.setStatus(req.body?.status=='ok'?'ok':'rejected',+req.params.id);
  // 审核通过 → 通知评论作者
  if(req.body?.status=='ok'){const c=await comments.getAuditInfo(+req.params.id);
    if(c)await notify(c.uid,'audit',{pid:c.pid,title:c.title,ok:1,body:(c.body||'').slice(0,80)})}
  res.json({ok:1})});
router.delete('/admin/comments/:id',staff,async(req,res)=>{await comments.remove(+req.params.id);res.json({ok:1})});
// ---- 用户 ----
router.get('/admin/users',boss,async(req,res)=>res.json(await users.listAll()));
router.post('/admin/users',boss,async(req,res)=>{
  const n=str(req.body?.name),m=str(req.body?.email).toLowerCase(),w=pwd(req.body?.pw);
  if(!NAME.test(n)||!EMAIL.test(m)||w.length<8)return bad(res,'请填写用户名、有效邮箱，密码至少 8 位');
  try{await users.insertWithRole({name:n,email:m,pw:await hash(w),role:req.body?.role=='mod'?'mod':'user',ts:now()})}
  catch(e){if(e.code=='ER_DUP_ENTRY')return bad(res,'用户名或邮箱已存在');throw e}
  res.json({ok:1})});
router.post('/admin/users/:id',boss,async(req,res)=>{await users.setRole(req.body?.role=='mod'?'mod':'user',+req.params.id);res.json({ok:1})});
router.delete('/admin/users/:id',boss,async(req,res)=>{await users.remove(+req.params.id);res.json({ok:1})});
// ---- 敏感词管理（P1-14 策略层，最小 CRUD） ----
router.get('/admin/words',boss,async(req,res)=>res.json(await words.listAll()));
router.post('/admin/words',boss,async(req,res)=>{
  const w=str(req.body?.word).slice(0,64);if(!w)return bad(res,'请填写敏感词');
  try{await words.add(w)}
  catch(e){if(e.code=='ER_DUP_ENTRY')return bad(res,'敏感词已存在');throw e}
  await refreshWords();res.json({ok:1})});
router.delete('/admin/words/:id',boss,async(req,res)=>{
  const d=await words.remove(+req.params.id);await refreshWords();
  if(!d.affectedRows)return bad(res,'敏感词不存在',404);res.json({ok:1})});
// ---- 治理：禁言 / 封禁（P1-15 策略层） ----
router.post('/admin/users/:id/mute',boss,async(req,res)=>{
  const id=+req.params.id,d=+(req.body?.days),reason=str(req.body?.reason).slice(0,200);
  if(![1,7,30,-1].includes(d))return bad(res,'days 仅支持 1/7/30/-1');
  const until=d===-1?-1:now()+d*86400;
  const r=await moderation.mute(until,id);
  if(!r.affectedRows)return bad(res,'用户不存在或不可处置',404);
  await notify(id,'system',{title:'你已被禁言',by:'管理员',reason,until});
  res.json({ok:1,until})});
router.post('/admin/users/:id/unmute',boss,async(req,res)=>{
  const r=await moderation.unmute(+req.params.id);
  if(!r.affectedRows)return bad(res,'用户不存在',404);res.json({ok:1})});
router.post('/admin/users/:id/ban',boss,async(req,res)=>{
  const id=+req.params.id,reason=str(req.body?.reason).slice(0,200);
  const r=await moderation.ban(reason,id);
  if(!r.affectedRows)return bad(res,'用户不存在或不可处置',404);
  await sess.removeByUid(id); // 封禁即踢下线
  await notify(id,'system',{title:'你的账号已被封禁',by:'管理员',reason});
  res.json({ok:1})});
router.post('/admin/users/:id/unban',boss,async(req,res)=>{
  const r=await moderation.unban(+req.params.id);
  if(!r.affectedRows)return bad(res,'用户不存在',404);res.json({ok:1})});
// ---- 附件管理 ----
router.get('/admin/uploads',staff,async(req,res)=>{ // 附件管理
  try{const files=fs.readdirSync(UP).map(f=>{const st=fs.statSync(path.join(UP,f));return{name:f,size:st.size,ts:Math.floor(st.mtimeMs/1000)}});
    res.json(files.filter(x=>!x.name.startsWith('.')).sort((a,b)=>b.ts-a.ts))}catch(e){res.json([])}});
router.delete('/admin/uploads/:name',staff,async(req,res)=>{
  let nm=str(req.params.name);
  // 拒绝路径分隔符；保留点号（与上传端清洗规则一致，a..b.png 可删）
  if(!nm||/[\\/]/.test(nm))return bad(res,'非法文件名',400);
  nm=path.basename(nm);
  if(!/^[\p{L}\p{N}_.\-]+$/u.test(nm))return bad(res,'非法文件名',400);
  // path.resolve 包含性校验：解析后必须仍在 uploads 之内（防 .. 逃逸）
  const root=path.resolve(UP),fp=path.resolve(UP,nm);
  if(!fp.startsWith(root+path.sep))return bad(res,'非法文件名',400);
  if(fs.existsSync(fp)){fs.rmSync(fp);res.json({ok:1})}else bad(res,'文件不存在',404)});
// ---- 关于我（T7：settings.k='about_md'） ----
router.post('/admin/about',boss,async(req,res)=>{
  await settings.upsert('about_md',str(req.body?.md).slice(0,20000));
  res.json({ok:1})});
// ---- 友链 CRUD（boss；POST 带 id 为更新，否则新建） ----
router.get('/admin/links',boss,async(req,res)=>res.json(await linksRepo.listAll()));
router.post('/admin/links',boss,async(req,res)=>{
  const d=req.body||{},name=str(d.name).slice(0,60),url=str(d.url).slice(0,255);
  if(!name||!url)return bad(res,'请填写名称与链接');
  if(!/^https?:\/\//i.test(url))return bad(res,'链接需以 http:// 或 https:// 开头'); // P2-2：入库前协议白名单
  const f={name,url,intro:str(d.intro).slice(0,200),sort:+(d.sort)||0};
  if(d.id){const row=await linksRepo.getById(+d.id);if(!row)return bad(res,'友链不存在',404);
    await linksRepo.update({...f,id:+d.id});return res.json({ok:1,id:+d.id})}
  const ins=await linksRepo.create({...f,ts:now()});
  res.json({ok:1,id:ins.insertId})});
router.delete('/admin/links/:id',boss,async(req,res)=>{
  const d=await linksRepo.remove(+req.params.id);
  if(!d.affectedRows)return bad(res,'友链不存在',404);res.json({ok:1})});
// ---- 留言板审核（T7 UI + T12 API） ----
router.get('/admin/messages',staff,async(req,res)=>res.json(await messagesRepo.listAdmin(str(req.query.status||''))));
router.post('/admin/messages/:id',staff,async(req,res)=>{
  const st=req.body?.status=='ok'?'ok':'rejected';
  const d=await messagesRepo.setStatus(st,+req.params.id);
  if(!d.affectedRows)return bad(res,'留言不存在',404);res.json({ok:1})});
router.post('/admin/messages/:id/reply',staff,async(req,res)=>{
  const b=str(req.body?.body).slice(0,1000);if(!b)return bad(res,'回复内容不能为空');
  const row=await messagesRepo.getById(+req.params.id);
  if(!row)return bad(res,'留言不存在',404);
  await messagesRepo.setReply({id:+req.params.id,reply_body:b,reply_uid:req.u.id,reply_ts:now()});
  res.json({ok:1})});
module.exports={upload,router};
