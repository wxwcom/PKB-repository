// 文章/评论/收藏/专栏/修订路由（T4/T5/T6）
const express=require('express');
const config=require('../config');
const{auth}=require('../middlewares/auth');
const guard=require('../middlewares/guard');
const{bad,str,now,likeEsc,isStaff}=require('../lib/util');
const{lim}=require('../middlewares/limit');
const posts=require('../db/repos/posts');
const comments=require('../db/repos/comments');
const favs=require('../db/repos/favs');
const users=require('../db/repos/users');
const throttle=require('../db/repos/throttle');
const settings=require('../db/repos/settings');
const revisions=require('../db/repos/revisions');
const columns=require('../db/repos/columns');
const{filterText}=require('../services/moderation');
const{notify}=require('../services/notify');
const mail=require('../services/mail');
const mention=require('../services/mention');

const setK=async k=>settings.get(k);
const r=express.Router();
// 作者或 staff（arch §7-3；本轮 posts.uid 已落地）
const canEdit=(row,u)=>!!u&&(row.uid===u.id||isStaff(u));
const snap=async pid=>{ // 保存后全量快照（rev=MAX+1），超限删最旧
  const p=await posts.getAny(pid);if(!p)return;
  const rev=await revisions.nextRev(pid);
  await revisions.create({pid,rev,title:p.title,tags:p.tags,summary:p.summary,body:p.body,uid:p.uid||1,ts:now()});
  const keep=+(await setK('rev_keep'))||50;
  await revisions.trimOld(pid,keep);
};
const loadPost=async(id,u)=>{ // 带作者/专栏信息的文章；无权限或不存在返回 null
  const p=await posts.getVisible(id,isStaff(u));
  return p||null;
};
// ---- 文章 ----
r.get('/posts',async(req,res)=>{
  const{q:kw,tag,fav,page,size}=req.query;
  const opts={
    staffAll:!!(req.query.all&&isStaff(req.u)),
    kw:kw?likeEsc(kw):null,
    tag:tag?likeEsc(tag):null,
    favUid:fav&&req.u?req.u.id:null
  };
  if(page){ // 带 page → {list,total,page,size}（arch §3.2 兼容约定）
    const pg=Math.max(1,+page||1),sz=Math.min(50,Math.max(1,+size||20));
    const total=await posts.count(opts);
    const list=await posts.listPage({...opts,page:pg,size:sz});
    return res.json({list,total,page:pg,size:sz});
  }
  res.json(await posts.list(opts))});
r.get('/posts/:id',async(req,res)=>{
  const id=+req.params.id,p=await loadPost(id,req.u);
  if(!p)return bad(res,'文章不存在',404);
  if(!req.query.nv){await posts.incViews(id);p.views++}
  const cs=await comments.listByPost(id,req.u?.id||0);
  const my=await likes.myKinds(req.u?.id||0,cs.map(c=>c.id));
  const mySet=new Set(my.map(x=>x.cid+'|'+x.kind));
  p.comments=cs.map(c=>({...c,can_del:!!req.u&&(c.uid===req.u.id||isStaff(req.u)),nickname:c.nickname||c.name,
    liked:mySet.has(c.id+'|like'),thanked:mySet.has(c.id+'|thanks')}));
  p.fav=!!req.u&&!!await favs.exists(req.u.id,id);
  p.favs=await favs.countByPost(id);
  if(p.column_id){const col=await columns.getById(p.column_id);p.column=col||null;
    if(col){p.prev=await posts.neighbor(p.column_id,p.ts,0);p.next=await posts.neighbor(p.column_id,p.ts,1)}}
  res.json(p)});
r.get('/posts/:id/related',async(req,res)=>{
  const id=+req.params.id,p=await posts.getAny(id);
  if(!p||(!isStaff(req.u)&&p.status!=='pub'))return bad(res,'文章不存在',404);
  res.json(await posts.related(id,p.tags))});
// ---- 修订历史（作者或 staff） ----
r.get('/posts/:id/revisions',auth,async(req,res)=>{
  const id=+req.params.id,p=await posts.getAny(id);
  if(!p)return bad(res,'文章不存在',404);
  if(!canEdit(p,req.u))return bad(res,'无权限',403);
  res.json(await revisions.listByPid(id))});
r.get('/posts/:id/revisions/:rev',auth,async(req,res)=>{
  const id=+req.params.id,p=await posts.getAny(id);
  if(!p)return bad(res,'文章不存在',404);
  if(!canEdit(p,req.u))return bad(res,'无权限',403);
  const rev=await revisions.getOne(id,+req.params.rev);
  if(!rev)return bad(res,'版本不存在',404);
  res.json(rev)});
r.post('/posts/:id/revisions/:rev/rollback',auth,async(req,res)=>{
  const id=+req.params.id,p=await posts.getAny(id);
  if(!p)return bad(res,'文章不存在',404);
  if(!canEdit(p,req.u))return bad(res,'无权限',403);
  const target=await revisions.getOne(id,+req.params.rev);
  if(!target)return bad(res,'版本不存在',404);
  await snap(id); // 回滚前先快照当前态（历史只增不改）
  await posts.restoreContent({id,title:target.title,tags:target.tags,summary:target.summary,body:target.body,upd:now()});
  res.json({ok:1})});
// ---- 两级评论 ----
r.post('/posts/:id/comments',auth,guard,async(req,res)=>{
  const b=str(req.body?.body).slice(0,1000);if(!b)return bad(res,'评论不能为空');
  if(await throttle.bump('cm:'+req.u.id,60)>5)return bad(res,'评论太频繁，请稍后再试',429);
  // 层级≤2：回复的回复归并到该一级
  let parentId=+(req.body?.parent_id||0)||null;
  if(parentId){
    const parent=await comments.getById(parentId);
    if(!parent||parent.pid!==+req.params.id)return bad(res,'回复的评论不存在',404);
    parentId=parent.parent_id||parent.id;
  }
  // 敏感词（P1-14 策略层）：sw_action=reject→400 / pending→强制待审
  const sw=filterText(b);let forcePending=false;
  if(sw.hits.length){const act=await setK('sw_action')||'reject';if(act!=='pending')return bad(res,'内容包含违禁词',400);forcePending=true}
  const trust=!forcePending&&(req.u.role!='user'||!!(await comments.hasTrusted(req.u.id)));
  const ins=await comments.create({pid:+req.params.id,uid:req.u.id,parent_id:parentId,body:b,status:trust?'ok':'pending',ts:now()});
  const cid=ins.insertId,anchor='c'+cid;
  const p=await posts.getMeta(+req.params.id);
  const title=p?p.title:'',link=mail.linkOf(+req.params.id,anchor);
  // 评论 → 通知文章作者；回复 → 再通知父评论作者
  if(p&&p.uid&&p.uid!==req.u.id){
    await notify(p.uid,'comment',{pid:p.id,title,by:req.u.name,body:b.slice(0,80),anchor});
    mail.fanoutEmail(p.uid,mail.tplComment,{title,by:req.u.name,body:b.slice(0,200),link}).catch(()=>{});
  }
  if(parentId){
    const par=await comments.getById(parentId);
    if(par&&par.uid!==req.u.id&&par.uid!==p?.uid){
      await notify(par.uid,'reply',{pid:+req.params.id,title,by:req.u.name,body:b.slice(0,80),anchor});
      mail.fanoutEmail(par.uid,mail.tplReply,{title,by:req.u.name,body:b.slice(0,200),link}).catch(()=>{});
    }
  }
  // @提及（≤5、排除自己、同人去重；超限截断并在响应附 ignored）
  const{targets,ignored}=await mention.resolve(b,{excludeUid:req.u.id,limit:5});
  for(const t of targets){
    await notify(t.id,'mention',{pid:+req.params.id,title,by:req.u.name,body:b.slice(0,80),anchor});
    mail.fanoutEmail(t.id,mail.tplMention,{title,by:req.u.name,body:b.slice(0,200),link}).catch(()=>{});
  }
  if(!trust){ // 待审核时邮件提醒审核员（可配置）
    const mails=await users.staffEmails(req.u.email);
    for(const m of mails)mail.mail(m.email,'新评论待审核 · 技术分享站',`<p>${mail.escHtml(req.u.name)} 在《${mail.escHtml(title)}》发表了评论，等待审核：</p><blockquote>${mail.escHtml(b.slice(0,200))}</blockquote><p><a href="${config.BASE_URL}/admin">去后台审核</a></p>`).catch(()=>{});
  }
  res.json({ok:1,pending:!trust,ignored})});
// 删自己的评论（本人或 staff）
r.delete('/comments/:id',auth,async(req,res)=>{
  const c=await comments.getById(+req.params.id);
  if(!c)return bad(res,'评论不存在',404);
  if(c.uid!==req.u.id&&!isStaff(req.u))return bad(res,'无权限',403);
  await comments.remove(+req.params.id);
  res.json({ok:1})});
r.post('/posts/:id/fav',auth,guard,lim(30,60,'fav'),async(req,res)=>{ // P2-5：禁言/封禁拦截 + 限频；P3-8：INSERT IGNORE 使 toggle 竞态不再 500
  const a=[req.u.id,+req.params.id];
  const ins=await favs.add(a[0],a[1]);if(!ins.affectedRows)await favs.remove(a[0],a[1]);res.json({ok:1})});
// ---- 评论点赞/感谢（T12，切换式） ----
const likes=require('../db/repos/likes');
const toggleReact=kind=>async(req,res)=>{
  const cid=+req.params.id;
  const c=await comments.getById(cid);
  if(!c)return bad(res,'评论不存在',404);
  await likes.toggle({uid:req.u.id,cid,kind,ts:now()});
  const n=await likes.recompute(cid);
  res.json({ok:1,n:kind==='like'?n.likes:n.thanks});
};
r.post('/comments/:id/like',auth,guard,lim(60,60,'react'),toggleReact('like'));
r.post('/comments/:id/thanks',auth,guard,lim(60,60,'react'),toggleReact('thanks'));
// ---- 专栏 ----
r.get('/columns',async(req,res)=>res.json(await columns.listWithCounts()));
r.get('/columns/:id/posts',async(req,res)=>{
  const id=+req.params.id,col=await columns.getById(id);
  if(!col)return bad(res,'专栏不存在',404);
  const pg=Math.max(1,+(req.query.page)||1),sz=Math.min(50,Math.max(1,+(req.query.size)||20));
  const total=await columns.countPostsAll(id);
  const list=await columns.posts({id,limit:sz,offset:(pg-1)*sz});
  res.json({list,total,page:pg,size:sz,col:{id:col.id,name:col.name,intro:col.intro}})});
module.exports=r;
