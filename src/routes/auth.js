// 账号与个人空间路由（T4/T5/T6/T11）
const express=require('express'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const{pipeline}=require('stream/promises');
const config=require('../config');
const{auth}=require('../middlewares/auth');
const{lim}=require('../middlewares/limit');
const{bad,str,pwd,now,sha,rnd,hash,check,U,NAME,EMAIL,isStaff,parseJ}=require('../lib/util');
const guard=require('../middlewares/guard');
const{filterText}=require('../services/moderation');
const users=require('../db/repos/users');
const sess=require('../db/repos/sess');
const tokens=require('../db/repos/tokens');
const throttle=require('../db/repos/throttle');
const settings=require('../db/repos/settings');
const userPrefs=require('../db/repos/user_prefs');
const postsRepo=require('../db/repos/posts');
const commentsRepo=require('../db/repos/comments');
const favsRepo=require('../db/repos/favs');
const homeMsgs=require('../db/repos/home_msgs');
const mail=require('../services/mail');
const UP=config.UPLOAD_DIR;

const r=express.Router();
r.get('/me',(req,res)=>res.json({user:req.u?U(req.u):null}));
r.post('/register',lim(10,3600,'reg'),async(req,res)=>{
  const n=str(req.body?.name),m=str(req.body?.email).toLowerCase(),w=pwd(req.body?.pw);
  if(!NAME.test(n))return bad(res,'用户名需 2-20 位，仅限字母、数字、汉字、下划线');
  if(!EMAIL.test(m))return bad(res,'邮箱格式不正确');
  if(w.length<8)return bad(res,'密码至少 8 位');
  let u;try{const ins=await users.insert({name:n,email:m,pw:await hash(w),verified:config.NEEDV?0:1,ts:now()});u={id:ins.insertId}}
  catch(e){if(e.code=='ER_DUP_ENTRY')return bad(res,'用户名或邮箱已被注册');throw e}
  if(config.NEEDV){const vt=await tokens.mk(u.id,'verify',86400);mail.sendVerify(u.id,n,m,vt).catch(console.error);} // 同步建令牌再发信（竞态根治）：sendVerify 不再内部重建令牌，避免其异步 DELETE 吞掉并行写入的同 kind 令牌
  res.json({ok:1,verify:config.NEEDV})});
r.get('/verify',async(req,res)=>{
  const t=req.query.t;let r=await tokens.use(t)('verify');
  if(r)await users.setVerified(r.uid);
  if(!r){ // 邮箱变更验证（kind='email'）：通过才替换 email 并置 verified
    r=await tokens.use(t)('email');
    if(r){const pe=await settings.get('pe:'+r.uid);if(pe)await users.setEmailVerified(pe,r.uid);await settings.remove('pe:'+r.uid,'pe:'+r.uid)}
  }
  res.redirect('/#/v/'+(r?'ok':'bad'))});
r.post('/resend',lim(5,3600,'rs'),async(req,res)=>{const id=str(req.body?.id),u=id&&await users.findUnverified(id);
  if(u&&await throttle.bump('mail:'+u.id,3600)<=3)mail.sendVerify(u.id,u.name,u.email).catch(console.error);res.json({ok:1})});
r.post('/login',async(req,res)=>{
  const id=str(req.body?.name),w=pwd(req.body?.pw),k1=`lg:ip:${req.ip}`,k2=`lg:${req.ip}|${id.toLowerCase()}`,W=900;
  const t=Math.max(await throttle.wait(k1,30,W),await throttle.wait(k2,5,W));
  if(t)return bad(res,`尝试次数过多，请 ${t} 分钟后再试`,429);
  const u=id&&await users.findByLogin(id);
  const ok=u?await check(w,u.pw):(await hash(w),false);
  if(!ok){await throttle.bump(k1,W);await throttle.bump(k2,W);return bad(res,'账号或密码错误',401)}
  if(u.banned)return bad(res,'账号已被封禁：'+(u.ban_reason||'无'),403); // 登录同口径拦截
  if(!u.verified)return res.status(403).json({err:'邮箱尚未验证，请先点击邮件中的链接',verify:true});
  await throttle.remove(k2);
  const s=rnd();await sess.create(sha(s),u.id,now()+30*86400);
  res.cookie('sid',s,{httpOnly:true,sameSite:'lax',secure:config.BASE_URL.startsWith('https'),maxAge:30*864e5}).json({user:U(u)})});
r.post('/logout',async(req,res)=>{if(req.tok)await sess.removeByTok(req.tok);res.clearCookie('sid').json({ok:1})});
r.post('/forgot',lim(5,3600,'fg'),async(req,res)=>{
  const m=str(req.body?.email).toLowerCase(),u=m&&await users.findByEmail(m);
  if(u&&await throttle.bump('mail:'+u.id,3600)<=3){const l=`${config.BASE_URL}/#/reset/${await tokens.mk(u.id,'reset',1800)}`;
    mail.mail(m,'重置密码 · 技术分享站',`<p>${mail.escHtml(u.name)}，你好：</p><p>请在 30 分钟内点击下面的链接设置新密码：</p><p><a href="${l}">${l}</a></p><p>如果不是你本人操作，请忽略这封邮件。</p>`).catch(()=>{})} // P3-1：补 catch，防 loadMailCfg 抖动成 unhandled rejection
  res.json({ok:1})});
r.post('/reset',lim(10,3600,'rt'),async(req,res)=>{
  const w=pwd(req.body?.pw);if(w.length<8)return bad(res,'密码至少 8 位');
  const rec=await tokens.use(req.body?.token)('reset');if(!rec)return bad(res,'链接无效或已过期，请重新申请');
  await users.setPasswordAndVerified(await hash(w),rec.uid);
  await sess.removeByUid(rec.uid);
  res.json({ok:1})});
// ---- T11 自助改密：改后清其他会话（保留当前）；限频防旧密码爆破 ----
r.post('/me/password',auth,lim(10,3600,'mepw'),async(req,res)=>{
  const old=pwd(req.body?.old),w=pwd(req.body?.pw);
  if(!(await check(old,req.u.pw)))return bad(res,'旧密码错误',400);
  if(w.length<8)return bad(res,'密码至少 8 位');
  await users.setPassword(await hash(w),req.u.id);
  await sess.removeOthers(req.u.id,req.tok); // 清其他会话，保留当前
  res.json({ok:1})});
// ---- T11 自助改邮箱：验证通过才替换（P1-2：IP 限频 + 每账号发信限频，防邮件轰炸） ----
r.post('/me/email',auth,lim(5,3600,'meem'),async(req,res)=>{
  const m=str(req.body?.email).toLowerCase(),w=pwd(req.body?.pw);
  if(!EMAIL.test(m))return bad(res,'邮箱格式不正确');
  if(!(await check(w,req.u.pw)))return bad(res,'密码错误',400);
  if(m===String(req.u.email||'').toLowerCase())return bad(res,'新邮箱与当前邮箱相同');
  if(await users.emailExists(m))return bad(res,'该邮箱已被使用');
  if(await throttle.bump('mail:'+req.u.id,3600)>3)return bad(res,'验证邮件发送过于频繁，请稍后再试',429);
  await settings.upsert('pe:'+req.u.id,m); // 待验证邮箱暂存（验证通过才落库）
  const link=`${config.BASE_URL}/api/verify?t=${await tokens.mk(req.u.id,'email',86400)}`;
  mail.mail(m,'验证新邮箱 · 技术分享站',`<p>${mail.escHtml(req.u.name)}，你好：</p><p>请点击下面的链接完成新邮箱验证，验证通过后才会替换：</p><p><a href="${link}">${link}</a></p>`).catch(()=>{});
  res.json({ok:1})});
// ---- T11 邮件偏好（默认关） ----
r.get('/me/prefs',auth,async(req,res)=>res.json(await userPrefs.get(req.u.id)));
r.post('/me/prefs',auth,async(req,res)=>{await userPrefs.setEmailNotify(req.u.id,!!req.body?.email_notify);res.json({ok:1,...await userPrefs.get(req.u.id)})});
// ---- T11 资料与头像 ----
r.post('/me/profile',auth,async(req,res)=>{
  const nickname=str(req.body?.nickname).slice(0,32),sign=str(req.body?.sign).slice(0,200);
  if(nickname.length>32)return bad(res,'昵称最多 32 字');
  await users.setProfile({nickname,sign,id:req.u.id});
  res.json({ok:1,nickname,sign})});
// ---- 我的主页自定义（自有域：只写 req.u.id，服务端不接受任何 uid 参数；②二期 8 项） ----
const THEMES=['','rose','indigo','jade','amber','violet'];
r.post('/me/homepage',auth,async(req,res)=>{
  const bio=pwd(req.body?.bio).slice(0,5000);
  const banner=str(req.body?.banner).slice(0,255);
  if(banner&&!banner.startsWith('/uploads/'))return bad(res,'横幅仅支持站内上传图片');
  const skills=str(req.body?.skills).slice(0,300);
  const raw=Array.isArray(req.body?.links)?req.body.links:[];
  if(raw.length>10)return bad(res,'自定义链接最多 10 条');
  const links=raw.map(x=>({t:str(x?.t).slice(0,40),u:str(x?.u).slice(0,255)}))
    .filter(x=>x.t&&/^https?:\/\//i.test(x.u)); // 入库 https 白名单（http/https），无标题/非法 URL 静默丢弃
  // ① 精选代表作：≤5，必须是自己的已发布文章（防越权引用他人/草稿）
  const featIds=[...new Set((Array.isArray(req.body?.featured)?req.body.featured:[]).map(x=>+x).filter(x=>Number.isInteger(x)&&x>0))].slice(0,5);
  if(featIds.length){
    const got=await postsRepo.listFeatured(req.u.id,featIds);
    if(got.length!==featIds.length)return bad(res,'精选代表作需为你自己已发布的文章');
  }
  // ② 公告弹窗内容（Markdown ≤1000；访客点「我已了解」后按内容哈希记住）
  const notice=pwd(req.body?.notice).slice(0,1000);
  // ④ 主题色：白名单 5 预设（空=默认梅粉）
  const theme=THEMES.includes(str(req.body?.theme))?str(req.body?.theme):'';
  // ⑤ 动态开关 / ⑧ 留言开关（缺省沿用现值，防旧客户端误重置）
  const showAct=req.body?.show_activity===undefined?+req.u.show_activity||0:(req.body?.show_activity?1:0);
  const allowMsg=req.body?.allow_msg===undefined?+req.u.allow_msg||1:(req.body?.allow_msg?1:0);
  // ⑥ 分享卡片文案（留空时前端回退昵称/签名）
  const shareTitle=str(req.body?.share_title).slice(0,100),shareDesc=str(req.body?.share_desc).slice(0,200);
  // ⑦ 相册：≤9，仅收站内 /uploads/；保存时 diff 回收被移除的 gl_ 旧图
  const gallery=(Array.isArray(req.body?.gallery)?req.body.gallery:[])
    .map(x=>str(x).slice(0,255)).filter(x=>x.startsWith('/uploads/')).slice(0,9);
  const oldGal=parseJ(req.u.gallery);
  for(const old of oldGal){
    if(!gallery.includes(old)&&old.startsWith('/uploads/')){
      try{
        const nm=path.basename(decodeURIComponent(old.replace('/uploads/','')));
        if(nm.startsWith('gl_')){const root=path.resolve(UP),fp=path.resolve(UP,nm);
          if(fp.startsWith(root+path.sep)&&fs.existsSync(fp))fs.rm(fp,()=>{})}
      }catch(e){/* 静默 */}
    }
  }
  // 旧横幅回收（bn_ 前缀 + basename/resolve 包含性校验，与头像删除同口径）
  const oldBn=req.u.banner;
  if(oldBn&&oldBn!==banner&&oldBn.startsWith('/uploads/')){
    try{
      const nm=path.basename(decodeURIComponent(oldBn.replace('/uploads/','')));
      if(nm.startsWith('bn_')){const root=path.resolve(UP),fp=path.resolve(UP,nm);
        if(fp.startsWith(root+path.sep)&&fs.existsSync(fp))fs.rm(fp,()=>{})}
    }catch(e){/* 静默 */}
  }
  await users.setHomepage({bio,banner,links:JSON.stringify(links),skills,
    featured:JSON.stringify(featIds),notice,theme,show_activity:showAct,
    share_title:shareTitle,share_desc:shareDesc,gallery:JSON.stringify(gallery),allow_msg:allowMsg,id:req.u.id});
  res.json({ok:1,bio,banner,links,skills,featured:featIds,notice,theme,show_activity:showAct,share_title:shareTitle,share_desc:shareDesc,gallery,allow_msg:allowMsg})});
// ① 精选代表作挑选器：自有文章轻量清单（含草稿状态，前端仅放行 pub 勾选）
r.get('/me/posts',auth,async(req,res)=>res.json(await postsRepo.listMine(req.u.id,100)));
r.delete('/me/avatar',auth,async(req,res)=>{
  const old=req.u.avatar;
  if(old&&old.startsWith('/uploads/')){ // 仅回收本服务生成的头像（av_ 前缀），防孤儿文件
    const nm=path.basename(decodeURIComponent(old.replace('/uploads/','')));
    if(nm.startsWith('av_')){ // path.resolve 包含性校验：解析后必须仍在 uploads 之内
      const root=path.resolve(UP),fp=path.resolve(UP,nm);
      if(fp.startsWith(root+path.sep)&&fs.existsSync(fp))fs.rm(fp,()=>{}); // 失败静默，不影响响应
    }
  }
  await users.setAvatar('',req.u.id);res.json({ok:1})});
// ---- T11 个人主页（公开；含②二期：精选/徽章/动态/留言板） ----
r.get('/u/:name',async(req,res)=>{
  const u=await users.findByName(str(req.params.name));
  if(!u||u.banned)return bad(res,'用户不存在',404);
  const uid=u.id;
  const featIds=parseJ(u.featured).map(x=>+x).filter(x=>Number.isInteger(x)&&x>0).slice(0,5);
  const[ps,cs,fs2,pc,cc,fc,likes,feats,msgs,msgN]=await Promise.all([
    postsRepo.listByUser(uid,10),
    commentsRepo.listByUser(uid,10),
    favsRepo.listByUser(uid,10),
    postsRepo.countByUser(uid),
    commentsRepo.countByUser(uid),
    favsRepo.countByUser(uid),
    commentsRepo.likesReceived(uid),
    postsRepo.listFeatured(uid,featIds),
    homeMsgs.listByTo(uid,20),
    homeMsgs.countByTo(uid)]);
  // ⑤ 最近动态：发文+过审评论合并倒序；show_activity=0 时不返回（隐私开关）
  const acts=(u.show_activity?[
    ...ps.map(p=>({type:'post',id:p.id,title:p.title,ts:p.ts})),
    ...cs.filter(c=>c.status=='ok').map(c=>({type:'cm',pid:c.pid,title:c.title,ts:c.ts}))
  ].sort((a,b)=>b.ts-a.ts).slice(0,20):[]);
  res.json({user:{...U(u),ts:u.ts},
    posts:{list:ps,total:pc},comments:{list:cs,total:cc},favs:{list:fs2,total:fc},
    featured:feats,
    badges:{days:Math.max(0,Math.floor((now()-(+u.ts||now()))/86400)),posts:pc,likes},
    activity:acts,
    msgs:{list:msgs,total:msgN}})});
// ---- ⑧ 主页留言板（allow_msg 开关；无审核，敏感词直接拒；页主/留言人可删） ----
r.post('/u/:name/msg',auth,guard,lim(10,3600,'hm'),async(req,res)=>{
  const to=await users.findByName(str(req.params.name));
  if(!to||to.banned)return bad(res,'用户不存在',404);
  if(!to.allow_msg)return bad(res,'主人已关闭主页留言');
  const b=str(req.body?.body).slice(0,1000);if(!b)return bad(res,'留言不能为空');
  if(filterText(b).hits.length)return bad(res,'内容包含违禁词',400);
  const ins=await homeMsgs.create({to_uid:to.id,uid:req.u.id,body:b,ts:now()});
  res.json({ok:1,id:ins.insertId})});
r.delete('/home_msgs/:id',auth,async(req,res)=>{
  const m=await homeMsgs.getById(+req.params.id||0);
  if(!m)return bad(res,'留言不存在',404);
  if(m.uid!==req.u.id&&m.to_uid!==req.u.id&&!isStaff(req.u))return bad(res,'无权删除',403);
  await homeMsgs.remove(m.id);res.json({ok:1})});
// ---- T6 @提及候选（登录，≤8） ----
r.get('/users/mention',auth,async(req,res)=>{
  const kw=str(req.query.q).slice(0,20);
  if(!kw)return res.json([]);
  res.json(await users.searchMention(kw,8))});
module.exports=r;
