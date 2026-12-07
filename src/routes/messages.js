// 留言板路由（T12）：公开列表（pending 仅本人/staff）+ 先审后发
const express=require('express');
const{auth}=require('../middlewares/auth');
const guard=require('../middlewares/guard');
const{bad,str,now,isStaff}=require('../lib/util');
const messages=require('../db/repos/messages');
const throttle=require('../db/repos/throttle');
const settings=require('../db/repos/settings');
const{filterText}=require('../services/moderation');

const r=express.Router();
const setK=async k=>settings.get(k);
// 留言列表（公开；pending 仅本人与 staff 可见）
r.get('/messages',async(req,res)=>{
  const pg=Math.max(1,+(req.query.page)||1),sz=Math.min(50,Math.max(1,+(req.query.size)||20));
  const uid=req.u?.id||0,staff=isStaff(req.u);
  const total=await messages.countVisible({uid,staff});
  const list=await messages.listVisible({uid,staff,limit:sz,offset:(pg-1)*sz});
  res.json({list,total,page:pg,size:sz})});
// 发留言（登录 + guard + 敏感词 + 限频；先审后发）
r.post('/messages',auth,guard,async(req,res)=>{
  const b=str(req.body?.body).slice(0,1000);if(!b)return bad(res,'留言不能为空');
  if(await throttle.bump('msg:'+req.u.id,3600)>10)return bad(res,'留言太频繁，请稍后再试',429);
  const sw=filterText(b);let forcePending=false;
  if(sw.hits.length){const act=await setK('sw_action')||'reject';if(act!=='pending')return bad(res,'内容包含违禁词',400);forcePending=true}
  const trust=!forcePending&&(req.u.role!='user');
  const ins=await messages.create({uid:req.u.id,body:b,status:trust?'ok':'pending',ts:now()});
  res.json({ok:1,id:ins.insertId,pending:!trust})});
module.exports=r;
