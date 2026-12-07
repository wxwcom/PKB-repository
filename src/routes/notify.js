// 通知路由（T4）：/api/notify*
const express=require('express');
const{auth}=require('../middlewares/auth');
const notifies=require('../db/repos/notifies');

const r=express.Router();
r.get('/notify',auth,async(req,res)=>{
  const list=await notifies.listByUid(req.u.id);
  // JSON 列防御式解析（Bug-B 修复）：仅在 string 时才 parse
  res.json(list.map(x=>({...x,payload:typeof x.payload==='string'?JSON.parse(x.payload||'{}'):(x.payload||{})})))});
r.get('/notify/unread',auth,async(req,res)=>res.json({n:await notifies.unreadCount(req.u.id)}));
r.post('/notify/read',auth,async(req,res)=>{await notifies.markRead(req.u.id,+(req.body?.id||0));res.json({ok:1})});
r.post('/notify/read-all',auth,async(req,res)=>{await notifies.markAllRead(req.u.id);res.json({ok:1})}); // 真·全部已读
module.exports=r;
