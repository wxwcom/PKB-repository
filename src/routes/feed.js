// RSS 2.0 + sitemap.xml + /p/:id SEO 直出（T5/T8）：挂在根路径（server.js app.use('/',feedRoutes)）
const express=require('express'),fs=require('fs'),path=require('path');
const config=require('../config');
const posts=require('../db/repos/posts');
const settings=require('../db/repos/settings');
const XE={'&':'&'+'amp;','<':'&'+'lt;','>':'&'+'gt;','"':'&'+'quot;',"'":'&'+'#39;'}; // XML 转义（源码避免实体字面量）
const escXml=s=>String(s??'').replace(/[&<>"']/g,c=>XE[c]);
const r=express.Router();
r.get('/feed.xml',async(req,res)=>{
  const items=await posts.recent(20);
  const name=(await settings.get('site_name'))||'技术分享站';
  const desc=(await settings.get('site_desc'))||'技术分享站 · 最新文章';
  const xml=['<?xml version="1.0" encoding="UTF-8"?>','<rss version="2.0"><channel>',
    `<title>${escXml(name)}</title>`,`<link>${escXml(config.BASE_URL)}/</link>`,`<description>${escXml(desc)}</description>`,
    '<language>zh-CN</language>'];
  for(const p of items){
    xml.push('<item>',
      `<title>${escXml(p.title)}</title>`,
      `<link>${escXml(config.BASE_URL)}/#/p/${p.id}</link>`,
      `<guid isPermaLink="false">post-${p.id}</guid>`,
      `<description>${escXml(p.summary||'')}</description>`,
      `<pubDate>${new Date((p.ts||0)*1000).toUTCString()}</pubDate>`,
      '</item>');
  }
  xml.push('</channel></rss>');
  res.set('Content-Type','application/rss+xml; charset=utf-8').send(xml.join('\n'));
});
// sitemap.xml（T8 SEO）：近期文章 + 固定页
r.get('/sitemap.xml',async(req,res)=>{
  const items=await posts.recent(100);
  const urls=[`${config.BASE_URL}/`,`${config.BASE_URL}/#/about`,`${config.BASE_URL}/#/board`]
    .concat(items.map(p=>`${config.BASE_URL}/#/p/${p.id}`));
  const xml=['<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    .concat(urls.map(u=>`<url><loc>${escXml(u)}</loc></url>`))
    .concat(['</urlset>']).join('\n');
  res.set('Content-Type','application/xml; charset=utf-8').send(xml);
});
// GET /p/:id 真实路径：服务端注入 og meta + canonical 后直出 SPA shell（内联脚本 location.replace 到 /#/p/:id；非 SSR）
r.get('/p/:id',async(req,res)=>{
  const p=await posts.getVisible(+req.params.id,0);
  if(!p)return res.redirect('/');
  const name=(await settings.get('site_name'))||'技术分享站';
  const title=escXml(p.title+' - '+name),desc=escXml(p.summary||'');
  const img=escXml(p.cover||''),url=escXml(config.BASE_URL+'/p/'+p.id);
  let html;
  try{html=fs.readFileSync(path.join(config.PUBLIC_DIR,'index.html'),'utf8')}catch(e){return res.redirect('/#/p/'+p.id)}
  // 先剥掉静态壳里的全部 og:*（P3-12：按 property="og: 前缀统一剥，防止壳新增 og:type 等时漏剥重复）
  html=html.replace(/<meta property="og:[^"]*"[^>]*>/g,'');
  html=html.replace('<head>','<head><link rel="canonical" href="'+url+'"><meta property="og:title" content="'+title+'"><meta property="og:description" content="'+desc+'"><meta property="og:image" content="'+img+'"><meta property="og:url" content="'+url+'">');
  html=html.replace('</head>','<script>location.replace("/#/p/'+p.id+'")</script></head>');
  res.set('Content-Type','text/html; charset=utf-8').send(html);
});
module.exports=r;
