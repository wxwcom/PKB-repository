// 站点公开信息路由（T4/T7）：GET /api/site · GET /api/links
const express=require('express');
const config=require('../config');
const settings=require('../db/repos/settings');
const linksRepo=require('../db/repos/links');

const r=express.Router();
r.get('/site',async(req,res)=>{
  const logo=await settings.get('logo'),name=await settings.get('site_name');
  const wxpay=await settings.get('wxpay'),alipay=await settings.get('alipay');
  const desc=await settings.get('site_desc'),foot=await settings.get('site_foot');
  const sw_action=await settings.get('sw_action')||'reject'; // 敏感词处置策略（后台 UI 回显用，附加字段）
  const smtp=await settings.get('smtp_host')||config.SMTP.host?{configured:true}:{configured:false};
  const tt=async k=>k?'?t='+(await settings.get(k+'_ts')||''):'';
  res.json({logo:logo?logo+await tt('logo'):null,name:name||null,
    wxpay:wxpay?wxpay+await tt('wxpay'):null,alipay:alipay?alipay+await tt('alipay'):null,
    desc:desc||null,foot:foot||null,sw_action,smtp})});
// 友链（公开）
r.get('/links',async(req,res)=>res.json(await linksRepo.listAll()));
// 关于我（公开：settings.k='about_md'）
r.get('/about',async(req,res)=>res.json({md:(await settings.get('about_md'))||''}));
module.exports=r;
