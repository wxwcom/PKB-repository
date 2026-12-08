// 前台应用脚本（T8/T12）：品牌闭环 / 渲染增强 / 阅读体验 / 留言板 / 点赞感谢
let me,ALL,COLS,SITE={logo:null,name:null};
const R=document.documentElement;
// ---- 品牌：site_name/logo 一处配置全站生效（顶栏/标题/右栏/页脚/文档标题） ----
const paintLogo=()=>{
  const img=SITE.logo?'<img class="logo-img" src="'+SITE.logo+'" alt="logo">':'<i>&lt;/&gt;</i>';
  const s=document.getElementById('logo-slot');if(s)s.innerHTML=img;
  const r=document.getElementById('rail-logo');if(r)r.innerHTML=img;
  const nm=SITE.name||'技术分享站';
  const hn=document.getElementById('site-name');if(hn)hn.textContent=nm;
  const rn=document.getElementById('rail-name');if(rn)rn.textContent=nm;
};
const loadSite=async()=>{try{
  SITE=await api('site');paintLogo();
  if(SITE.name)document.title=SITE.name;
  if(SITE.foot){const f=document.getElementById('site-foot');if(f)f.textContent=SITE.foot}
}catch(e){}};
const th=()=>R.dataset.theme=localStorage.t||'light';th();
$('#th').onclick=()=>{localStorage.t=R.dataset.theme=='dark'?'light':'dark';th();applyHljsTheme()};
// 代码高亮双主题样式切换
const applyHljsTheme=()=>{
  const dark=R.dataset.theme=='dark';
  const l=document.getElementById('hljs-light'),d=document.getElementById('hljs-dark');
  if(l)l.disabled=dark;if(d)d.disabled=!dark;
};
// ---- 通知 ----
const loadNotify=async()=>{try{
  const un=await api('notify/unread');const b=document.getElementById('nbadge');
  if(b){b.style.display=un.n?'grid':'none';b.textContent=un.n>99?'99+':un.n}
}catch(e){}};
// 登录用户头像芯片（顶栏/右栏）：有图显图，无图回退首字母（与 .me-av 渐变字块同语言）
const meAv=(cls='me-av')=>me&&me.avatar?`<img class="${cls}" src="${esc(me.avatar)}" alt="">`:`<span class="${cls}">${esc((me.nickname||me.name||'?')[0].toUpperCase())}</span>`;
const openNotify=async()=>{
  let panel=document.getElementById('npanel');
  if(panel){panel.remove();return}
  panel=document.createElement('div');panel.id='npanel';panel.className='npanel';
  document.body.append(panel);
  panel.innerHTML='<div class="nph">通知 <button class="npc" aria-label="关闭通知面板">✕</button></div><div class="npb">加载中…</div>';
  panel.querySelector('.npc').onclick=()=>panel.remove();
  try{
   const list=await api('notify');
   const body=panel.querySelector('.npb');
   body.innerHTML=list.length?list.map(x=>`<div class="np-item ${x.rd?'':'unread'}" data-id="${x.id}" data-pid="${esc(x.payload.pid||'')}" data-anchor="${esc(x.payload.anchor||'')}" tabindex="0">
     <b>${x.type=='comment'?'💬 新评论':x.type=='audit'?'✅ 审核通过':x.type=='mention'?'📣 提到了你':x.type=='reply'?'↩️ 新回复':'📢 系统'}</b>
     <span>${esc(x.payload.title||'')}</span>
     <small>${x.payload.by?'来自 '+esc(x.payload.by)+' · ':''}${D(x.ts)}</small>
   </div>`).join(''):'<p class="muted" style="text-align:center;padding:20px 0">暂无通知</p>';
   body.querySelectorAll('.np-item').forEach(el=>el.onclick=async()=>{
    try{await api('notify/read','POST',{id:+el.dataset.id})}catch(e){}
    const pid=el.dataset.pid,anchor=el.dataset.anchor;
    if(pid){panel.remove();location.hash='#/p/'+pid+(anchor?'?c='+anchor.replace(/^c/,''):'')}
    else loadNotify();
   });
   await api('notify/read-all','POST').catch(()=>{});
   loadNotify();
  }catch(e){panel.querySelector('.npb').innerHTML='<p class="muted">加载失败</p>'}
};
const nb=document.getElementById('nb');
if(nb)nb.onclick=openNotify;
// ---- SEO：动态 meta description / og:* ----
const setMeta=(title,desc,img)=>{
  if(title)document.title=title+' - '+(SITE.name||'技术分享站');
  const set=(sel,attr,val)=>{if(!val)return;let el=document.querySelector(sel);
    if(!el){el=document.createElement('meta');el.setAttribute(attr,sel.replace(/^meta\[|^meta|\]$/g,'').replace(/.*=/,'').replace(/['"\]]/g,''));document.head.append(el)}
    el.setAttribute('content',val)};
  if(desc){
    let d=document.querySelector('meta[name="description"]');
    if(!d){d=document.createElement('meta');d.name='description';document.head.append(d)}
    d.content=desc;
    ['og:title','og:description','og:image'].forEach((k,i)=>{
      const prop=k;let el=document.querySelector(`meta[property="${prop}"]`);
      if(!el){el=document.createElement('meta');el.setAttribute('property',prop);document.head.append(el)}
      el.setAttribute('content',i==0?(title||''):i==1?desc:(img||SITE.logo||''));
    });
  }
};
// ---- 小组件 ----
const T=x=>(x||'').split(',').filter(Boolean).map(t=>`<span class="tag" data-t="${esc(t)}" tabindex="0">${esc(t)}</span>`).join('');
const card=p=>{const ch=(p.title||"?").trim()[0]||"?";const cc=(p.comments&&p.comments.length)||0;
  const media=p.cover?`<img class="pcov" src="${esc(p.cover)}" alt="" loading="lazy">`:`<div class="av-sq">${esc(ch)}</div>`;
  return `<article class="it" data-id="${p.id}"><div class="inner">${media}<div class="body"><h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p><div class="mt">${T(p.tags)}<span>${D(p.ts)}</span><span>${p.views} 阅读</span><span>♥ ${p.fav}</span>${p.author?'<span>作者 '+esc(p.author)+'</span>':''}</div></div>${cc?`<span class="replies">💬 ${cc}</span>`:""}</div></article>`};
// 作者 chip（有头像显图、无则色块）
const authorChip=(p,cls)=>{
  const name=p.author||'站长';
  const av=p.authorAvatar?`<img src="${esc(p.authorAvatar)}" alt="">`:`<span class="av-sm">${esc(name[0])}</span>`;
  return `<span class="author-chip ${cls||''}">${av}<a href="#/u/${encodeURIComponent(p.author||'admin')}" style="color:inherit;text-decoration:none">${esc(name)}</a></span>`;
};
async function init(){try{await loadSite()}catch(e){console.warn('site load fail',e)}try{me=(await api('me')).user}catch(e){me=null}
 if(me)loadNotify();$('#ua').innerHTML=me?`<span class="ua-chip">${meAv('me-av sm')}<b>${esc(me.nickname||me.name)}</b></span> ${me.role!='user'?'<a class="ua-link" href="/admin">后台</a> ':''}<a class="ua-link" href="#/u/${encodeURIComponent(me.name)}">我的主页</a> <a class="ua-link" href="#" id="lo">退出</a>`:'<button class="btn p" onclick="login()">登录 / 注册</button>';if(me)$('#lo').onclick=async e=>{e.preventDefault();const mine=me.name;try{await api('logout','POST')}catch(x){toast(x)}await init();if(!me&&location.hash.startsWith('#/u/'+encodeURIComponent(mine)))location.hash='#/';else route()}}
function showQr(k){const url=SITE[k];if(!url)return;const m=document.createElement('div');m.className='mask';m.onclick=e=>{if(e.target==m)m.remove()};
 m.innerHTML=`<div class="auth qr-modal"><button class="x" aria-label="关闭" onclick="this.closest('.mask').remove()">✕</button><div class="badge">${k=='wxpay'?'💬':'🅰️'}</div><h2>${k=='wxpay'?'微信赞助':'支付宝赞助'}</h2><p class="sub">扫码请站长喝杯奶茶 · 站点完全免费</p><img class="qr-img" src="${url}" alt="收款码"></div>`;
 document.body.append(m)}
function login(mode){const m=document.createElement('div');m.className='mask';document.body.append(m);let k=mode||'in';
 m.onclick=e=>{if(e.target==m)m.remove()};
 const v=id=>($('#'+id)?.value||'').trim();
 const ICON={
  u:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.4-3.6 4.2-5.4 7.5-5.4s6.1 1.8 7.5 5.4"/></svg>',
  m:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5.5" width="18" height="13" rx="2.6"/><path d="M3.6 7.2 12 13l8.4-5.8"/></svg>',
  k:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4.5" y="10" width="15" height="10" rx="2.4"/><path d="M8 10V7.6a4 4 0 0 1 8 0V10"/></svg>'
 };
 const F=(id,ic,ph,type)=>`<div class="field">${ICON[ic]}<input id="${id}" type="${type||'text'}" placeholder="${ph}"></div>`;
 const draw=()=>{m.innerHTML=`<div class="auth">
  <button class="x" id="cx" aria-label="关闭">✕</button>
  <div class="badge">&lt;/&gt;</div>
  <h2>${k=='in'?'欢迎回来':k=='up'?'创建账号':'重置密码'}</h2>
  <p class="sub">${k=='in'?'登录后可收藏文章、参与评论与同步收藏夹':k=='up'?'注册后即可参与讨论、收藏与下载资源':'输入注册邮箱，我们会发送一封重置邮件'}</p>
  ${k=='fg'?'':`<div class="tabs"><button data-m="in" class="${k=='in'?'on':''}">登录</button><button data-m="up" class="${k=='up'?'on':''}">注册</button></div>`}
  ${k=='fg'?F('em','m','注册邮箱','email'):k=='up'?F('un','u','用户名（2-20 位）')+F('em','m','邮箱，用于验证与找回','email')+F('pw','k','密码（至少 8 位）','password'):F('un','u','用户名或邮箱')+F('pw','k','密码','password')}
  <button class="go" id="go">${k=='in'?'登 录':k=='up'?'注 册':'发送重置邮件'}</button>
  <p class="foot">${k=='fg'?'<a href="#" data-m="in">返回登录</a>':k=='in'?'<a href="#" data-m="up">没有账号？注册</a><a href="#" data-m="fg">忘记密码？</a>':'<a href="#" data-m="in">已有账号？返回登录</a>'}</p>
  <p class="rs muted" id="rs"></p></div>`;
  m.querySelectorAll('[data-m]').forEach(a=>a.onclick=e=>{e.preventDefault();k=a.dataset.m;draw()});
  $('#cx').onclick=()=>m.remove();$('#go').onclick=go};
 const go=async()=>{try{
  if(k=='fg'){await api('forgot','POST',{email:v('em')});toast('若该邮箱已注册，重置邮件已发送，请查收');return m.remove()}
  if(k=='up'){const r=await api('register','POST',{name:v('un'),email:v('em'),pw:$('#pw').value});if(r.verify){k='in';draw();toast('注册成功！请到邮箱点击验证链接，然后登录');return}}
  await api('login','POST',{name:v('un'),pw:$('#pw').value});m.remove();await init();route()
 }catch(x){toast(x);if(x.verify){$('#rs').innerHTML='<a href="#" id="rl">没收到？重发验证邮件</a>';$('#rl').onclick=async e=>{e.preventDefault();await api('resend','POST',{id:v('un')});toast('验证邮件已重发，请查收')}}}};
 draw()}
// ---- 首页/列表 ----
async function home(tag,q,fav,hot){ALL=ALL||await api('posts');COLS=COLS||await api('columns').catch(()=>[])||[];
 let ps;
 if(q)ps=await api('posts?'+new URLSearchParams({q}));
 else if(fav)ps=await api('posts?'+new URLSearchParams({fav:1}));
 else if(tag)ps=await api('posts?'+new URLSearchParams({tag}));
 else ps=ALL;
 if(hot)ps=[...ps].sort((a,b)=>b.views-a.views);
 const tags=[...new Set(ALL.flatMap(p=>(p.tags||'').split(',')).filter(Boolean))];
 const NAVI='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 10v10h14V10"/></svg>';
 const NAVS='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3.5 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8L6.6 20l1-6-4.3-4.2 6-.9z"/></svg>';
 const NAVF='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 5 13h6l-1 9 8-11h-6z"/></svg>';
 const NAVT='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12.5V5a1.5 1.5 0 0 1 1.5-1.5h7.5L21 12l-8.5 8.5z"/><circle cx="8" cy="8" r="1.4"/></svg>';
 const NAVB='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H8l-4 3z"/></svg>';
 const NAVA='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.4"/><path d="M5 20c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5"/></svg>';
 const NAVC='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>';
 const nav=`<aside class="nav">
  <a href="#/" class="${!tag&&!fav&&!hot&&!q?'on':''}"><span class="ic">${NAVI}</span>首页</a>
  <a href="#/hot" class="${hot?'on':''}"><span class="ic">${NAVF}</span>热门</a>
  <a href="#/fav" class="${fav?'on':''}"><span class="ic">${NAVS}</span>我的收藏</a>
  <a href="#/board"><span class="ic">${NAVB}</span>留言板</a>
  <a href="#/about"><span class="ic">${NAVA}</span>关于我</a>
  ${COLS.length?`<div class="grp-row"><div class="grp">专栏</div><a href="#/cols">全部</a></div>${COLS.map(c=>`<a href="#/c/${c.id}"><span class="ic">${NAVC}</span>${esc(c.name)}</a>`).join('')}`:''}
  ${tags.length?'<div class="grp">兴趣节点</div>':''}
  ${tags.map(t=>`<a href="#/t/${encodeURIComponent(t)}" class="${tag===t?'on':''}"><span class="ic">${NAVT}</span>${esc(t)}</a>`).join('')}
 </aside>`;
 const banner=(!q&&!fav&&!hot&&!tag)?`<section class="banner"><div class="kick">Tech · Share · Forum</div><h1>踩过的坑，整理成<em>能直接用的答案</em></h1><p>${SITE.desc?esc(SITE.desc):'教程、工具与资源下载，持续更新。注册后可收藏、评论与下载附件。'}</p>${me?'':'<button class="go" onclick="login(\'up\')">立即注册</button>'}</section>`:'';
 const CHI='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.4"/><path d="M12 7.6V12l3 1.8"/></svg>';
 const CHH='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 5 13h6l-1 9 8-11h-6z"/></svg>';
 let head;
 if(q)head=`<div class="filters"><button class="chip on">搜索「${esc(q)}」· ${ps.length} 条</button><a class="chip" href="#/">清除</a></div>`;
 else if(fav)head=`<div class="filters"><a class="chip on" href="#/fav">我的收藏 · ${ps.length} 篇</a></div>`;
 else if(hot)head=`<div class="filters"><a class="chip on" href="#/hot">热门 · 按阅读量</a><a class="chip" href="#/">最新</a></div>`;
 else if(tag)head=`<div class="filters"><a class="chip" href="#/">最新</a><a class="chip" href="#/hot">热门</a><a class="chip on" href="#/t/${encodeURIComponent(tag)}">${esc(tag)} · ${ps.length} 篇</a></div>`;
 else head=`<div class="filters"><a class="chip on" href="#/"><span class="ic">${CHI}</span>最新 · ${ps.length} 篇</a><a class="chip" href="#/hot"><span class="ic">${CHH}</span>热门</a>${tags.slice(0,4).map(t=>`<a class="chip" href="#/t/${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>`;
 const CC=['c1','c2','c3','c4','c5'];
 const posts=ps.map(p=>{const ch=(p.title||'?').trim()[0]||'?';
   const media=p.cover?`<img class="pcov" src="${esc(p.cover)}" alt="" loading="lazy">`:`<div class="pav ${CC[p.id%5]}">${esc(ch)}</div>`;
   return `<article class="post ${p.pin?'pinned':''}" data-id="${p.id}" tabindex="0">${media}<div class="pbody"><h3 class="pt">${p.pin?'<span class="badge pin-b">📌 置顶</span>':''}${esc(p.title)}</h3><p class="psum">${esc(p.summary||'')}</p><div class="pmeta"><span class="node">${esc((p.tags||'').split(',')[0]||'文章')}</span>${p.colName?`<a class="col-tag" href="#/c/${p.column_id}" data-cid="${p.column_id}">${esc(p.colName)}</a>`:''}${(p.tags||'').split(',').filter(Boolean).slice(1).map(t=>`<span class="dot-sep">·</span><span class="tag" data-t="${esc(t)}" tabindex="0">${esc(t)}</span>`).join('')}<span class="dot-sep">·</span><span>${D(p.ts)}</span><span class="dot-sep">·</span><span>${p.views} 阅读</span>${p.author?`<span class="dot-sep">·</span>${authorChip(p)}`:''}</div></div><div class="preply"><span class="rcount ${p.fav>10?'hot':''}">♥ ${p.fav}</span></div></article>`}).join('');
 const top=[...ALL].sort((a,b)=>b.views-a.views).slice(0,6);
 const rail=`<aside class="rail">
  <div class="box beam hover-lift"><div class="site">
   <div class="head"><span class="mask-av" id="rail-logo">&lt;/&gt;</span><div><b id="rail-name">${esc(SITE.name||'技术分享站')}</b><small>登录可收藏、评论与下载附件</small></div></div>
   <p>${SITE.desc?esc(SITE.desc):'暖系外壳、硬核内核。这里是程序员、运维、建站玩家与技术宅的交流据点。'}</p>
   <div class="btns">${me?`<div class="me-row">${meAv()}<div class="me-info"><b>${esc(me.nickname||me.name)}</b><small>${me.role=='admin'?'站长 · 欢迎回来':'成员 · 欢迎回来'}</small></div>${me.role!='user'?'<a class="btn-line sm" href="/admin">进后台</a>':''}</div>`:'<button class="btn-fill" onclick="login()">登 录</button><button class="btn-line" onclick="login(\'up\')">注 册</button>'}</div>
  </div></div>
  ${top.length?`<div class="box"><div class="box-h"><span class="dot"></span>热门排行</div><div class="rank">${top.map((x,i)=>`<div class="row" data-id="${x.id}" style="cursor:pointer" tabindex="0"><span class="no">${i+1}</span><span class="nm">${esc(x.title)}</span><span class="pts"><b>${x.views}</b> 阅读</span></div>`).join('')}</div></div>`:''}
  <div class="box"><div class="box-h"><span class="dot"></span>标签</div><div class="box-b" style="display:flex;flex-wrap:wrap;gap:6px">${tags.map(t=>`<span class="tag" data-t="${esc(t)}" tabindex="0">${esc(t)}</span>`).join('')||'<span class="muted">暂无标签</span>'}</div></div>
  ${(SITE.wxpay||SITE.alipay)?`<div class="box"><div class="box-h"><span class="dot"></span>支持站长</div><div class="box-b sponsor-box"><p>站点完全免费。如果内容帮到了你，欢迎请站长喝杯奶茶 ☕</p><div class="sponsor-btns">${SITE.wxpay?`<button class="sponsor-btn wx" onclick="showQr('wxpay')"><span class="sp-ic">💬</span>微信赞助</button>`:''}${SITE.alipay?`<button class="sponsor-btn al" onclick="showQr('alipay')"><span class="sp-ic">🅰️</span>支付宝</button>`:''}</div></div></div>`:''}
 </aside>`;
 try{$('#app').innerHTML=nav+`<div class="main">${banner}${head}<div class="list-card">${posts||'<p class="muted" style="padding:26px 0">没有找到相关文章。</p>'}</div></div>`+rail;}catch(e){console.error('HOME-ERR:',e);toast(e)}
 $('#app').classList.remove('solo');
 paintLogo();
 setMeta(q?'搜索 '+q:(SITE.name||'技术分享站'),SITE.desc||'教程、工具与资源下载，持续更新。',SITE.logo||'');
 document.querySelectorAll('.rank .pts b').forEach(el=>{
   const target=+el.textContent||0;if(!target)return;
   const t0=performance.now(),dur=900;
   const tick=t=>{const k=Math.min(1,(t-t0)/dur);const e=1-Math.pow(1-k,3);
     el.textContent=Math.round(target*e);if(k<1)requestAnimationFrame(tick)};
   requestAnimationFrame(tick);
 });
 const f=document.getElementById('nav-sf');
 // 搜索表单已全局绑定一次（见文件底部），此处不再重复绑定
}
// ---- 评论树（两级）+ 点赞/感谢 ----
function renderComments(cs,me,postId){
  const top=cs.filter(c=>!c.parent_id),kids={};
  cs.filter(c=>c.parent_id).forEach(c=>{(kids[c.parent_id]=kids[c.parent_id]||[]).push(c)});
  const acts=c=>`<div class="cm-actions">
      <button class="btn-react ${c.liked?'on':''}" data-like="${c.id}" aria-label="点赞">♥ ${c.likes||0}</button>
      <button class="btn-react ${c.thanked?'on':''}" data-thanks="${c.id}" aria-label="感谢">🙏 ${c.thanks||0}</button>
      ${me?'<button class="btn-reply" data-cid="'+c.id+'">回复</button>':''}
      ${c.can_del?'<button class="btn-del" data-cid="'+c.id+'">删除</button>':''}
    </div>`;
  const one=c=>{
    const nm=c.nickname||c.name||'?';
    const av=c.avatar?`<img class="av" src="${esc(c.avatar)}" alt="">`:`<span class="av">${esc(nm[0])}</span>`;
    return `<div class="cm" id="c${c.id}" data-cid="${c.id}">${av}<b>${esc(nm)}</b>
      <a class="mchip" href="#/u/${encodeURIComponent(c.name)}" style="margin-left:4px">@${esc(c.name)}</a>
      <span class="muted" style="font-size:12px">${D(c.ts)}${c.status=='pending'?' · 审核中，仅你可见':''}</span>
      <div class="cbody">${esc(c.body).replace(/@([\p{L}\p{N}_]{2,20})/gu,(_,n)=>`<a class="mchip" href="#/u/${n}">@${n}</a>`)}</div>
      ${acts(c)}
      ${(kids[c.id]||[]).map(r=>`<div class="cm cm-reply" id="c${r.id}" data-cid="${r.id}">
        <b>${esc(r.nickname||r.name)}</b><span class="muted" style="font-size:12px"> ${D(r.ts)}${r.status=='pending'?' · 审核中':''}</span>
        <div class="cbody">${esc(r.body).replace(/@([\p{L}\p{N}_]{2,20})/gu,(_,n)=>`<a class="mchip" href="#/u/${n}">@${n}</a>`)}</div>
        ${acts(r)}
      </div>`).join('')}
    </div>`;
  };
  return top.map(one).join('')||'<p class="muted" style="padding:10px 0">还没有评论。</p>';
}
// ---- 文章详情 ----
async function post(id,re,hlCid){const p=await api('posts/'+id+(re?'?nv=1':''));
 setMeta(p.title,p.summary||'',p.cover||SITE.logo||'');
 const authorHtml=`<span class="mt-author">${authorChip(p)}</span>`;
 const col=p.column?`<div class="col-mini" style="margin-bottom:10px"><div class="box-h" style="margin-bottom:6px"><span class="dot"></span>本专栏 · <a href="#/c/${p.column.id}" style="color:var(--ac-h)">${esc(p.column.name)}</a></div></div>`:'';
 const pn=p.column?`<div class="pn-nav">${p.prev?`<a href="#/p/${p.prev.id}">← ${esc(p.prev.title)}</a>`:'<span></span>'}${p.next?`<a href="#/p/${p.next.id}">${esc(p.next.title)} →</a>`:'<span></span>'}</div>`:'';
 const sideNav=`<aside class="side"><a href="#/">← 返回列表</a><a href="#/fav">我的收藏</a><a href="#/board">留言板</a><a href="#/cols">专栏</a>${p.column?`<a href="#/c/${p.column.id}">专栏：${esc(p.column.name)}</a>`:''}${(me&&(me.role!='user'||me.id==p.uid))?'<a href="#" id="rev-open">修订历史</a>':''}</aside>`;
 $('#app').innerHTML=sideNav+`<div class="art"><main><h1>${esc(p.title)}</h1><div class="mt">${authorHtml}<span>${D(p.ts)}</span><span>${p.views} 阅读</span><span>约 ${Math.max(1,Math.round(String(p.body||'').length/400))} 分钟读完</span></div><div style="margin-top:12px">${T(p.tags)}</div><div class="md" id="md">${md(p.body)}</div><div id="rev-box"></div><div id="rel-box"></div><div style="margin:24px 0 0;padding-top:16px;border-top:1px solid var(--line-2)"><button class="btn ${p.fav?'p':''}" id="fv">${p.fav?'★ 已收藏':'☆ 收藏'} ${p.favs}</button></div>${(SITE.wxpay||SITE.alipay)?`<div class="sponsor-inline"><span>这篇内容对你有帮助？</span><div>${SITE.wxpay?`<button class="sponsor-btn wx sm" onclick="showQr('wxpay')">💬 微信赞助</button>`:''}${SITE.alipay?`<button class="sponsor-btn al sm" onclick="showQr('alipay')">🅰️ 支付宝</button>`:''}</div></div>`:''}<h3 style="margin:24px 0 8px;font-size:15px">评论 ${p.comments.length}</h3><div id="cmt-list">${renderComments(p.comments,me,id)}</div>${me?`<div style="margin-top:16px" class="mention-wrap"><textarea id="cb" rows="3" maxlength="1000" placeholder="写下你的想法，可用 @提及 他人（最多 5 人）"></textarea><div id="mdd"></div><div class="hp-btn-row"><button class="btn p" id="cs">发表评论</button><span class="muted" id="mcnt" style="font-size:12px"></span></div></div>`:'<p style="margin-top:16px"><button class="btn p" onclick="login()">登录后评论</button></p>'}</main><aside class="toc" id="toc"></aside></div>`;
 $('#app').classList.remove('solo');
 enhanceMd($('#md'));
 // TOC（id=sec-N）+ ≤880px 浮动「目录」按钮抽屉
 const heads=[...$('#md').querySelectorAll('h2,h3')];
 $('#toc').innerHTML=heads.map(h=>`<a href="#" data-h="${h.id}" class="${h.tagName=='H3'?'sub':''}">${esc(h.textContent)}</a>`).join('')||'<span class="muted">目录为空</span>';
 setupToc(heads);
 // 代码块复制按钮
 $('#md').querySelectorAll('pre').forEach(b=>{const c=document.createElement('button');c.textContent='复制';c.style.cssText='position:absolute;right:8px;top:8px;padding:3px 10px;font-size:11.5px;background:var(--surface);color:var(--m);border:1px solid var(--line);border-radius:5px;cursor:pointer';c.onmouseenter=()=>{c.style.color='var(--ac-h)';c.style.borderColor='var(--ac)'};c.onmouseleave=()=>{c.style.color='var(--m)';c.style.borderColor='var(--line)'};c.onclick=()=>navigator.clipboard.writeText(b.querySelector('code').textContent).then(()=>toast('已复制'));b.style.position='relative';b.append(c)});
 if(hlCid){const el=document.getElementById('c'+hlCid);if(el){el.classList.add('hl');el.scrollIntoView({behavior:'smooth',block:'center'})}}
 $('#fv').onclick=async()=>{if(!me)return login();await api(`posts/${id}/fav`,'POST');post(id,1,hlCid)};
 document.querySelectorAll('.btn-reply').forEach(b=>b.onclick=()=>{const ta=$('#cb');if(!ta)return;ta.dataset.pid=b.dataset.cid;ta.placeholder='回复评论…（可继续 @提及）';ta.focus()});
 document.querySelectorAll('.btn-del').forEach(b=>b.onclick=async()=>{
   if(!confirm('确定删除这条评论吗？'))return;
   try{await api('comments/'+b.dataset.cid,'DELETE');toast('已删除');post(id,1)}catch(e){toast(e)}});
 // 点赞 / 感谢（切换式；未登录弹登录框）
 document.querySelectorAll('[data-like]').forEach(b=>b.onclick=async()=>{
   if(!me)return login();
   try{const r=await api('comments/'+b.dataset.like+'/like','POST');b.innerHTML='♥ '+r.n;b.classList.toggle('on')}catch(e){toast(e)}});
 document.querySelectorAll('[data-thanks]').forEach(b=>b.onclick=async()=>{
   if(!me)return login();
   try{const r=await api('comments/'+b.dataset.thanks+'/thanks','POST');b.innerHTML='🙏 '+r.n;b.classList.toggle('on')}catch(e){toast(e)}});
 const ro=$('#rev-open');
 if(ro)ro.onclick=async e=>{
   e.preventDefault();
   try{
     const revs=await api(`posts/${id}/revisions`);
     const box=$('#rev-box');
     if(!box)return;
     if(box.dataset.open){box.dataset.open='';box.innerHTML='';return}
     box.dataset.open='1';
     box.innerHTML=`<div class="rev-list"><b>修订历史（最近 50 条）</b>${revs.map(r=>`<div class="rev-item"><span>rev ${r.rev} · ${D(r.ts)}</span><button data-rev="${r.rev}">回滚到此版本</button></div>`).join('')||'<p class="muted">暂无历史</p>'}</div>`;
     box.querySelectorAll('[data-rev]').forEach(btn=>btn.onclick=async()=>{
       if(!confirm('回滚到 rev '+btn.dataset.rev+'？当前内容会先存为新版本。'))return;
       try{await api(`posts/${id}/revisions/${btn.dataset.rev}/rollback`,'POST');toast('已回滚');post(id,1)}catch(e){toast(e)}});
   }catch(e){toast(e)}};
 const s=$('#cs');
 if(s)s.onclick=async()=>{
   const ta=$('#cb'),body=ta.value;
   try{
     const r=await api(`posts/${id}/comments`,'POST',{body,parent_id:+ta.dataset.pid||0});
     toast(r.pending?'已提交，审核通过后公开显示':(r.ignored?`评论成功（@提及超出 5 人已忽略 ${r.ignored} 人）`:'评论成功'));
     post(id,1)
   }catch(e){toast(e)}};
 setupMention(ta=>{},id);
 // 相关文章卡（T8 P2-2）
 try{
   const rel=await api(`posts/${id}/related`);
   if(rel.length)$('#rel-box').innerHTML=`<div class="rel-box"><h3 style="margin:24px 0 8px;font-size:15px">相关文章</h3><div class="rel-grid">${rel.map(x=>`<a class="rel-card" href="#/p/${x.id}">${x.cover?`<img src="${esc(x.cover)}" alt="" loading="lazy">`:''}<b>${esc(x.title)}</b><small>${esc((x.summary||'').slice(0,60))}</small></a>`).join('')}</div></div>`;
 }catch(e){}
}
// ---- TOC 高亮 + 阅读进度条（T8 P2-3） ----
let scrollBound=null;
function setupToc(heads){
  if(scrollBound){removeEventListener('scroll',scrollBound);scrollBound=null}
  const tocEl=$('#toc');if(!tocEl)return;
  // ≤880px：TOC 收为浮动「目录」按钮 + 抽屉
  let fab=document.getElementById('toc-fab');
  if(fab)fab.remove();
  if(innerWidth<=880&&heads.length){
    fab=document.createElement('button');fab.id='toc-fab';fab.className='toc-fab';fab.textContent='目录';
    document.body.append(fab);
    fab.onclick=()=>tocEl.classList.toggle('open');
    tocEl.classList.add('toc-drawer');
    tocEl.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>tocEl.classList.remove('open')));
  }else{tocEl.classList.remove('toc-drawer','open')}
  // 进度条
  let bar=document.getElementById('read-prog');
  if(!bar){bar=document.createElement('div');bar.id='read-prog';bar.className='read-prog';document.body.append(bar)}
  scrollBound=()=>{
    const h=document.documentElement;
    const ratio=h.scrollTop/Math.max(1,h.scrollHeight-h.clientHeight);
    bar.style.width=(ratio*100).toFixed(2)+'%';
    if(heads.length){
      let cur=heads[0];
      for(const hd of heads){if(hd.getBoundingClientRect().top<=90)cur=hd}
      tocEl.querySelectorAll('a').forEach(a=>a.classList.toggle('on',a.dataset.h==cur.id));
    }
  };
  addEventListener('scroll',scrollBound,{passive:true});
  scrollBound();
}
// @提及输入：300ms 防抖下拉，↑↓/Enter/Esc；第 6 个 toast 拒绝（taSel 支持评论框/留言板）
function setupMention(onPick,postId,taSel){
  const ta=$(taSel||'#cb'),dd=$('#mdd');if(!ta||!dd)return;
  let timer=null,items=[],sel=-1;
  const countMentions=()=>{const m=ta.value.match(/@([\p{L}\p{N}_]{2,20})/gu)||[];return new Set(m.map(x=>x.slice(1))).size};
  const close=()=>{dd.innerHTML='';items=[];sel=-1};
  const render=()=>{
    if(!items.length)return close();
    dd.innerHTML=`<div class="mention-dd">${items.map((u,i)=>`<div class="mi ${i===sel?'on':''}" data-i="${i}">${u.avatar?`<img src="${esc(u.avatar)}" alt="">`:''}<span>${esc(u.nickname||u.name)}</span><span class="muted" style="margin-left:auto;font-size:11px">@${esc(u.name)}</span></div>`).join('')}</div>`;
    dd.querySelectorAll('.mi').forEach(el=>el.onclick=()=>pick(+el.dataset.i));
  };
  const open=async q=>{
    try{
      items=await api('users/mention?q='+encodeURIComponent(q));
      if(!items.length)return close();
      sel=-1;render();
    }catch(e){close()}
  };
  const pick=i=>{
    const u=items[i];if(!u)return;
    if(countMentions()>=5){toast('单条评论最多 @5 人');close();return}
    const before=ta.value.replace(/@([\p{L}\p{N}_]{0,20})$/u,'');
    ta.value=before+'@'+u.name+' ';
    close();ta.focus();
    if(onPick)onPick(u);
  };
  ta.addEventListener('input',()=>{
    const m=/(?:^|\s)@([\p{L}\p{N}_]{0,20})$/u.exec(ta.value);
    if(m&&m[1]!==undefined){
      if(countMentions()>=5)return close();
      clearTimeout(timer);timer=setTimeout(()=>open(m[1]||''),300);
    } else close();
  });
  ta.addEventListener('keydown',e=>{
    if(!items.length)return;
    if(e.key==='ArrowDown'){e.preventDefault();sel=(sel+1)%items.length;render()}
    else if(e.key==='ArrowUp'){e.preventDefault();sel=(sel-1+items.length)%items.length;render()}
    else if(e.key==='Enter'&&sel>=0){e.preventDefault();pick(sel)}
    else if(e.key==='Escape'){close()}
  });
}
// ---- 专栏页 #/c/:id（?p= 翻页） ----
async function columnPage(id,page){
  const pg=Math.max(1,+page||1);
  const d=await api('columns/'+id+'/posts?'+new URLSearchParams({page:pg,size:20}));
  const col=d.col||{};
  const list=(d.list||[]).map((p,i)=>`<article class="post" data-id="${p.id}" tabindex="0">${p.cover?`<img class="pcov" src="${esc(p.cover)}" alt="" loading="lazy">`:`<div class="pav ${['c1','c2','c3','c4','c5'][p.id%5]}">${esc((p.title||'?')[0])}</div>`}<div class="pbody"><h3 class="pt">${(pg-1)*d.size+i+1}. ${esc(p.title)}</h3><p class="psum">${esc(p.summary||'')}</p><div class="pmeta"><span>${D(p.ts)}</span><span class="dot-sep">·</span><span>${p.views} 阅读</span></div></div></article>`).join('');
  const pages=Math.max(1,Math.ceil(d.total/d.size));
  const pager=pages>1?`<p style="display:flex;justify-content:center;gap:10px;align-items:center;margin:14px 0">
    ${pg>1?`<a class="btn" href="#/c/${id}?p=${pg-1}" style="display:inline-grid;padding:0 16px">上一页</a>`:''}
    <span class="muted">第 ${pg}/${pages} 页</span>
    ${pg<pages?`<a class="btn" href="#/c/${id}?p=${pg+1}" style="display:inline-grid;padding:0 16px">下一页</a>`:''}</p>`:'';
  $('#app').innerHTML=`<aside class="side"><a href="#/">← 返回列表</a><a href="#/board">留言板</a><a href="#/cols">专栏</a><a href="#/about">关于我</a></aside><div class="art"><main><div class="col-head"><h1>${esc(col.name||'专栏')}</h1><p class="muted">${esc(col.intro||'')}</p><p class="muted">共 ${d.total} 篇${pages>1?` · 第 ${pg}/${pages} 页`:''}</p></div><div class="list-card">${list||'<p class="muted" style="padding:20px">本专栏暂无文章。</p>'}</div>${pager}</main></div>`;
  $('#app').classList.remove('solo');
  setMeta(col.name||'专栏',col.intro||'','');
  document.querySelectorAll('.post').forEach(el=>el.onclick=()=>location.hash='#/p/'+el.dataset.id);
}
// ---- 公告弹窗（② 改型：交互式弹窗；唯一可点击项=「我已了解」；按内容哈希记住，改公告后重弹） ----
function showNotice(u,preview){
  const raw=String((u&&u.notice)||'');if(!raw.trim())return;
  let h=2166136261;for(let i=0;i<raw.length;i++){h^=raw.charCodeAt(i);h=Math.imul(h,16777619)>>>0}
  const key='tsn_'+((u&&u.id)||'pv')+'_'+h.toString(36);
  if(!preview){try{if(localStorage.getItem(key))return}catch(e){}}
  const mask=document.createElement('div');mask.className='n-mask';
  mask.setAttribute('role','dialog');mask.setAttribute('aria-modal','true');mask.setAttribute('aria-label','主页公告');
  mask.innerHTML=`<div class="n-card"><div class="n-body md">${md(raw)}</div><button class="btn p n-ok" type="button">我已了解</button></div>`;
  document.body.append(mask);
  const root=mask.querySelector('.md');if(root)enhanceMd(root);
  const btn=mask.querySelector('.n-ok');btn.focus();
  // 严格单一可点击项：无遮罩点击关闭、无 ESC 关闭
  btn.onclick=()=>{try{if(!preview)localStorage.setItem(key,'1')}catch(e){}mask.remove()};
}
// ---- 个人主页 #/u/:name（② 我的主页自定义二期：公告弹窗/主题色/徽章/精选/相册/动态/留言板） ----
async function userPage(name){
  const d=await api('u/'+encodeURIComponent(name));
  const u=d.user||{};
  const CC=['c1','c2','c3','c4','c5'];
  const av=u.avatar?`<img class="u-av" src="${esc(u.avatar)}" alt="">`:`<div class="u-av blk">${esc((u.nickname||u.name||'?')[0])}</div>`;
  const roleLabel=u.role=='admin'?'<span class="role-badge">站长</span>':u.role=='mod'?'<span class="role-badge">版主</span>':'';
  const own=me&&me.id==u.id;
  const themeCls=u.theme&&u.theme!='rose'?` th-${esc(u.theme)}`:' th-rose';
  const banner=u.banner?`<div class="uh-banner"><img src="${esc(u.banner)}" alt=""></div>`:'';
  const skills=(u.skills||'').split(/[,，\s]+/).filter(Boolean).slice(0,15);
  const skillsHtml=skills.length?`<div class="u-skills">${skills.map(s=>`<span class="chip">${esc(s)}</span>`).join('')}</div>`:'';
  const linksHtml=(u.links||[]).length?`<div class="u-links">${u.links.map(l=>`<a class="u-link" href="${esc(safe(l.u))}" target="_blank" rel="noopener">${esc(l.t)}</a>`).join('')}</div>`:'';
  const bioHtml=u.bio?`<div class="md u-bio">${md(u.bio)}</div>`:'';
  // ③ 成就徽章（自动生成：加入天数/发文数/获赞数）
  const bg=d.badges||{};
  const icCal='<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/></svg>';
  const icPen='<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  const icHeart='<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7-4.35-9.5-8.5C.8 9.6 2.4 6 6 6c2 0 3.2 1.1 4 2.2C10.8 7.1 12 6 14 6c3.6 0 5.2 3.6 3.5 6.5C19 16.65 12 21 12 21z"/></svg>';
  const badgesHtml=`<div class="u-badges"><span class="ub">${icCal} 加入 ${bg.days||0} 天</span><span class="ub">${icPen} ${bg.posts||0} 篇文章</span><span class="ub">${icHeart} ${bg.likes||0} 赞</span></div>`;
  // ① 精选代表作
  const featHtml=(d.featured||[]).length?`<section class="u-feat"><b class="u-sec-t">精选代表作</b>${d.featured.map(p=>`<article class="post" data-id="${p.id}" tabindex="0">${p.cover?`<img class="pcov" src="${esc(p.cover)}" alt="" loading="lazy">`:`<div class="pav ${CC[p.id%5]}">${esc((p.title||'?')[0])}</div>`}<div class="pbody"><h3 class="pt">${esc(p.title)}</h3><p class="psum">${esc(p.summary||'')}</p><div class="pmeta"><span>${D(p.ts)}</span><span class="dot-sep">·</span><span>${p.views} 阅读</span></div></div></article>`).join('')}</section>`:'';
  // ⑦ 相册
  const galHtml=(u.gallery||[]).length?`<section class="u-gal-sec"><b class="u-sec-t">相册</b><div class="u-gal">${u.gallery.map(g=>`<a href="${esc(safe(g))}" target="_blank" rel="noopener"><img src="${esc(safe(g))}" alt="" loading="lazy"></a>`).join('')}</div></section>`:'';
  const tabs={posts:d.posts,comments:d.comments,favs:d.favs,acts:d.activity||[]};
  const drawTab=k=>{
    if(k=='posts')return (tabs.posts.list||[]).map(p=>`<article class="post" data-id="${p.id}" tabindex="0">${p.cover?`<img class="pcov" src="${esc(p.cover)}" alt="" loading="lazy">`:`<div class="pav ${CC[p.id%5]}">${esc((p.title||'?')[0])}</div>`}<div class="pbody"><h3 class="pt">${esc(p.title)}</h3><p class="psum">${esc(p.summary||'')}</p><div class="pmeta"><span>${D(p.ts)}</span><span class="dot-sep">·</span><span>${p.views} 阅读</span></div></div></article>`).join('')||'<p class="muted" style="padding:14px">还没有文章。</p>';
    if(k=='comments')return (tabs.comments.list||[]).map(c=>`<div class="cm"><b><a href="#/p/${c.pid}" style="color:var(--ac-h)">${esc(c.title)}</a></b><div>${esc(c.body)}</div><small class="muted">${D(c.ts)}</small></div>`).join('')||'<p class="muted" style="padding:14px">还没有评论。</p>';
    if(k=='acts')return tabs.acts.length?`<div class="u-acts">${tabs.acts.map(a=>`<div class="u-act"><span class="t">${D(a.ts)}</span><span>${a.type=='post'?'发布了文章':'评论了'} <a href="#/p/${a.type=='post'?a.id:a.pid}">${esc(a.title||'')}</a></span></div>`).join('')}</div>`:'<p class="muted" style="padding:14px">暂无动态。</p>';
    return (tabs.favs.list||[]).map(p=>`<article class="post" data-id="${p.pid}" tabindex="0"><div class="pav ${CC[p.pid%5]}">${esc((p.title||'?')[0])}</div><div class="pbody"><h3 class="pt">${esc(p.title)}</h3><div class="pmeta"><span>${D(p.ts)}</span></div></div></article>`).join('')||'<p class="muted" style="padding:14px">还没有收藏。</p>';
  };
  // ⑧ 留言板（allow_msg=0 只读；登录可发；页主/留言人可删）
  const mlist=(d.msgs&&d.msgs.list)||[];
  const msgItem=m=>{
    const del=(me&&(me.id==m.uid||me.id==u.id||me.role!='user'))?`<button class="btn d sm msg-del" type="button" data-del="${m.id}">删除</button>`:'';
    return `<div class="msg-i"><div class="msg-hd"><span class="mchip"><a href="#/u/${esc(m.name)}">@${esc(m.name)}</a></span><small class="muted">${D(m.ts)}</small>${del}</div><div class="msg-b">${esc(m.body)}</div></div>`;
  };
  const msgHtml=`<section class="u-msgs"><b class="u-sec-t"><span class="b-dot"></span>留言板 <span class="b-count">${(d.msgs&&d.msgs.total)||0} 条</span></b>
  ${u.allow_msg?(me?`<div class="msg-form"><textarea id="msg-b" rows="3" maxlength="1000" placeholder="说点什么…（≤1000 字）"></textarea><div class="hp-btn-row"><button class="btn p nc-send" type="button" id="msg-send"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></svg>发布</button><span class="muted">友善交流，畅所欲言</span></div></div>`:'<p class="muted">登录后可留言。</p>'):'<p class="muted">主人已关闭主页留言。</p>'}
  <div id="msg-list">${mlist.map(msgItem).join('')||`<div class="b-empty"><div class="be-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.1A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z"/></svg></div><b>还没有留言，来坐沙发</b>${u.allow_msg?`<small>${me?'写下第一条留言，让这面墙热闹起来':'登录后即可留言，让这面墙热闹起来'}</small>`:''}</div>`}</div></section>`;
  $('#app').innerHTML=`<aside class="side"><a href="#/">← 返回列表</a><a href="#/cols">专栏</a><a href="#/board">留言板</a></aside><div class="art"><main>${banner}
  <div class="u-hwrap${themeCls}"><div class="u-head"><div class="u-row">${av}<div><h1 style="margin:0">${esc(u.nickname||u.name)}${roleLabel}${own?' <button class="btn-line sm" id="hp-edit-btn">编辑主页</button>':''}</h1><p class="muted" style="margin:4px 0 0">${esc(u.sign||'这个人很懒，什么都没写')}</p><p class="muted" style="margin:2px 0 0;font-size:12px">@${esc(u.name)} · 加入于 ${D(u.ts)}</p></div></div></div>
  ${badgesHtml}${skillsHtml}${linksHtml}</div>
  ${bioHtml}${featHtml}${galHtml}
  <div class="tab-bar"><button data-t="posts" class="on">文章 ${tabs.posts.total}</button><button data-t="comments">评论 ${tabs.comments.total}</button>${u.show_activity?'<button data-t="acts">动态</button>':''}<button data-t="favs">收藏 ${tabs.favs.total}</button></div>
  <div id="u-tab">${drawTab('posts')}</div>${msgHtml}<div id="hp-edit"></div></main></div>`;
  $('#app').classList.remove('solo');
  // ⑥ 分享卡片文案（自定义标题/描述，回退昵称/签名）
  setMeta(u.share_title||u.nickname||u.name,u.share_desc||u.sign||'',u.avatar||u.banner||'');
  const bindPosts=()=>document.querySelectorAll('#u-tab .post').forEach(el=>el.onclick=()=>location.hash='#/p/'+el.dataset.id);
  document.querySelectorAll('.tab-bar button').forEach(b=>b.onclick=()=>{
    document.querySelectorAll('.tab-bar button').forEach(x=>x.classList.remove('on'));
    b.classList.add('on');
    $('#u-tab').innerHTML=drawTab(b.dataset.t);
    bindPosts();
  });
  bindPosts();
  if(own)$('#hp-edit-btn').onclick=()=>hpEdit(u,name);
  if(u.bio)enhanceMd($('.u-bio'));
  // ⑧ 留言交互
  const sendBtn=$('#msg-send');
  if(sendBtn)sendBtn.onclick=async()=>{
    const b=$('#msg-b').value.trim();if(!b)return toast('留言不能为空');
    try{await api('u/'+encodeURIComponent(name)+'/msg','POST',{body:b});toast('已发布');userPage(name)}catch(x){toast(x)}
  };
  document.querySelectorAll('#msg-list [data-del]').forEach(el=>el.onclick=async()=>{
    if(!confirm('删除这条留言？'))return;
    try{await api('home_msgs/'+el.dataset.del,'DELETE');userPage(name)}catch(x){toast(x)}
  });
  // ② 公告弹窗（访客与主人都弹一次；内容变更后重弹）
  if(u.notice)showNotice(u);
}
// ---- 我的主页编辑面板（自有域：/api/me/profile + /api/me/homepage；②二期 8 项全量可编） ----
async function hpEdit(u,name){
  const box=$('#hp-edit');if(!box)return;
  let hpBanner=u.banner||'',hpTheme=u.theme||'rose';
  let hpGal=(u.gallery||[]).slice();
  const lkRows=ls=>ls.map((l,i)=>`<div class="hp-link-row" data-i="${i}"><input class="lk-t" placeholder="名称（≤40 字）" value="${esc(l.t)}"><input class="lk-u" placeholder="https://…" value="${esc(l.u)}"><button class="btn d sm" type="button" data-rm="${i}">删除</button></div>`).join('');
  const links=(u.links||[]).map(l=>({t:l.t||'',u:l.u||''}));
  // ① 精选代表作挑选器（仅自己的已发布文章可勾，≤5）
  let mine=[];
  try{mine=(await api('me/posts')).filter(p=>p.status=='pub')}catch(x){/* 拉取失败可稍后重开面板 */}
  const featSet=new Set((u.featured||[]).map(x=>+x));
  const featRows=mine.map(p=>`<label class="hp-feat-i"><input type="checkbox" data-fid="${p.id}" ${featSet.has(+p.id)?'checked':''}> <span>${esc(p.title)}</span> <small class="muted">${D(p.ts)}</small></label>`).join('')||'<p class="muted">暂无已发布文章。</p>';
  // ④ 主题色 5 预设
  const THS=[['rose','梅粉','#e56a8f'],['indigo','靛青','#5b6ee1'],['jade','松绿','#2e9e7c'],['amber','琥珀','#c98a2b'],['violet','紫罗兰','#9b5fc0']];
  const swBtns=THS.map(([k,l,c])=>`<button type="button" class="hp-sw${hpTheme==k?' on':''}" data-th="${k}" style="--sw:${c}">${l}</button>`).join('');
  box.innerHTML=`<div class="card hp-edit"><b>编辑我的主页</b>
  <div class="hp-av-row"><div class="hp-av-pv" id="hp-av-pv">${u.avatar?`<img src="${esc(u.avatar)}" alt="我的头像">`:`<span>${esc((u.nickname||u.name||'?')[0].toUpperCase())}</span>`}</div>
   <div class="hp-av-meta"><b>我的头像</b><p class="muted">≤2MB 图片（png/jpg/gif/webp），上传后立即生效（无需点「保存」）</p>
   <div class="hp-btn-row"><label class="btn">上传头像<input id="hp-av-f" type="file" accept=".png,.jpg,.jpeg,.gif,.webp"></label><button class="btn d" type="button" id="hp-av-rm"${u.avatar?'':' disabled'}>移除头像</button><span class="hp-av-st" id="hp-av-st" aria-live="polite">${u.avatar?'已设置 · 即时生效':'未设置 · 显示首字母'}</span></div></div></div>
  <p><input id="hp-nick" class="hp-slip" placeholder="昵称（≤32 字）" value="${esc(u.nickname||'')}"></p>
  <p><input id="hp-sign" class="hp-slip" placeholder="签名（≤200 字）" value="${esc(u.sign||'')}"></p>
  <div class="hp-note hp-n-tall"><textarea id="hp-bio" rows="5" maxlength="5000" placeholder="个人简介（支持 Markdown，≤5000 字）">${esc(u.bio||'')}</textarea></div>
  <p><input id="hp-skills" class="hp-slip" placeholder="兴趣 / 技能标签，用逗号分隔（最多 15 个）" value="${esc(u.skills||'')}"></p>
  <div class="hp-sec"><b>封面横幅</b><p class="muted" style="font-size:12px;margin:4px 0">建议宽幅图片，≤2MB；上传后随「保存」生效</p><div class="hp-btn-row"><label class="btn">上传横幅<input id="hp-banner-f" type="file" accept=".png,.jpg,.jpeg,.gif,.webp"></label><button class="btn d" type="button" id="hp-banner-rm">移除横幅</button><span class="muted" id="hp-banner-st">${hpBanner?'已设置':'未设置'}</span></div></div>
  <div class="hp-sec"><b>自定义链接（最多 10 条）</b><div id="hp-links">${lkRows(links)}</div><div class="hp-btn-row"><button class="btn" type="button" id="hp-link-add">+ 加一条</button></div></div>
  <div class="hp-sec"><b>精选代表作（最多 5 篇）</b><div id="hp-feat">${featRows}</div></div>
  <div class="hp-sec"><b>主页公告弹窗</b><p class="muted" style="font-size:12px;margin:4px 0">访客打开主页时弹窗展示，点「我已了解」关闭；内容修改后会重新弹出</p>
   <div class="hp-note"><textarea id="hp-notice" rows="3" maxlength="1000" placeholder="公告内容（支持 Markdown，≤1000 字）">${esc(u.notice||'')}</textarea></div>
   <div class="hp-btn-row"><button class="btn" type="button" id="hp-notice-pv">预览弹窗</button></div></div>
  <div class="hp-sec"><b>主页主题色（仅作用于头部）</b><p class="hp-sw-row" id="hp-themes">${swBtns}</p></div>
  <div class="hp-sec"><b>分享卡片文案</b><p class="muted" style="font-size:12px;margin:4px 0">分享主页链接时的标题/描述（留空回退昵称/签名）</p>
   <p><input id="hp-share-t" class="hp-slip" maxlength="100" placeholder="分享标题（≤100 字）" value="${esc(u.share_title||'')}"></p>
   <p><input id="hp-share-d" class="hp-slip" maxlength="200" placeholder="分享描述（≤200 字）" value="${esc(u.share_desc||'')}"></p></div>
  <div class="hp-sec"><b>相册（最多 9 张）</b><p class="hp-gal-edit" id="hp-gal"></p>
   <div class="hp-btn-row"><label class="btn">上传图片<input id="hp-gal-f" type="file" accept=".png,.jpg,.jpeg,.gif,.webp"></label></div></div>
  <div class="hp-sec"><label class="hp-tog"><input type="checkbox" id="hp-act" ${u.show_activity?'checked':''}> 公开最近动态（发文/评论时间线）</label>
   <label class="hp-tog"><input type="checkbox" id="hp-msg" ${u.allow_msg?'checked':''}> 允许他人在我的主页留言</label></div>
  <div class="hp-btn-row" style="margin-top:16px"><button class="btn p" id="hp-save">保存</button><button class="btn" type="button" id="hp-cancel">收起</button></div></div>`;
  box.scrollIntoView({behavior:'smooth',block:'nearest'});
  const drawGal=()=>{
    $('#hp-gal').innerHTML=hpGal.map((g,i)=>`<span class="hp-gi"><img src="${esc(safe(g))}" alt=""><button class="btn d sm" type="button" data-grm="${i}" title="移除">×</button></span>`).join('')||'<span class="muted" style="font-size:12px">未上传</span>';
  };
  drawGal();
  $('#hp-gal').onclick=e=>{
    const rm=e.target.closest('[data-grm]');
    if(rm){hpGal.splice(+rm.dataset.grm,1);drawGal()}
  };
  $('#hp-gal-f').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;e.target.value='';
    if(hpGal.length>=9)return toast('相册最多 9 张');
    try{
      const r=await fetch('/api/me/gallery?name='+encodeURIComponent(f.name),{method:'POST',body:f});
      const dd=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(dd.err||'上传失败');
      hpGal.push(dd.url);drawGal();toast('已上传，随「保存」生效');
    }catch(x){toast(x)}
  };
  $('#hp-themes').onclick=e=>{
    const b=e.target.closest('[data-th]');if(!b)return;
    hpTheme=b.dataset.th;
    document.querySelectorAll('#hp-themes .hp-sw').forEach(x=>x.classList.remove('on'));
    b.classList.add('on');
  };
  $('#hp-notice-pv').onclick=()=>showNotice({id:'pv',notice:$('#hp-notice').value},true);
  $('#hp-links').onclick=e=>{
    const rm=e.target.closest('[data-rm]');
    if(rm){if(!confirm('删除这条链接？'))return;const arr=collectLinks();arr.splice(+rm.dataset.rm,1);$('#hp-links').innerHTML=lkRows(arr);return}
  };
  const collectLinks=()=>[...document.querySelectorAll('#hp-links .hp-link-row')].map(r=>({t:r.querySelector('.lk-t').value.trim(),u:r.querySelector('.lk-u').value.trim()}));
  $('#hp-link-add').onclick=()=>{
    const arr=collectLinks();
    if(arr.length>=10)return toast('最多 10 条链接');
    arr.push({t:'',u:''});$('#hp-links').innerHTML=lkRows(arr);
  };
  $('#hp-banner-f').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{
      const r=await fetch('/api/me/banner?name='+encodeURIComponent(f.name),{method:'POST',body:f});
      const dd=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(dd.err||'上传失败');
      hpBanner=dd.url;$('#hp-banner-st').textContent='已上传（保存后生效）';toast('横幅已上传，点「保存」生效');
    }catch(x){toast(x)}
  };
  $('#hp-banner-rm').onclick=()=>{hpBanner='';$('#hp-banner-st').textContent='未设置（保存后生效）'};
  // 头像：后端即时落库（POST/DELETE /api/me/avatar），上传/移除后同步刷新预览 + 顶栏/右栏芯片 + 主页大头像
  const refreshAv=()=>{
    const pv=$('#hp-av-pv');if(pv)pv.innerHTML=me&&me.avatar?`<img src="${esc(me.avatar)}" alt="我的头像">`:`<span>${esc((u.nickname||u.name||'?')[0].toUpperCase())}</span>`;
    const chip=document.querySelector('.ua-chip .me-av');if(chip)chip.outerHTML=meAv('me-av sm');
    const railAv=document.querySelector('.me-row .me-av');if(railAv)railAv.outerHTML=meAv();
    const big=document.querySelector('.u-head .u-av');
    if(big)big.outerHTML=me&&me.avatar?`<img class="u-av" src="${esc(me.avatar)}" alt="">`:`<div class="u-av blk">${esc((u.nickname||u.name||'?')[0].toUpperCase())}</div>`;
    const st=$('#hp-av-st');if(st){st.className='hp-av-st';st.textContent=me&&me.avatar?'已设置 · 即时生效':'未设置 · 显示首字母'}
    const rm=$('#hp-av-rm');if(rm)rm.disabled=!(me&&me.avatar);
  };
  $('#hp-av-f').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;e.target.value='';
    if(f.size>2*1024*1024)return toast('头像需小于 2MB');   // 前端预检，与后端 413 同文案
    const pv=$('#hp-av-pv'),st=$('#hp-av-st');
    if(st){st.className='hp-av-st busy';st.textContent='上传中…'}
    if(pv)pv.classList.add('busy');
    try{
      const r=await fetch('/api/me/avatar?name='+encodeURIComponent(f.name),{method:'POST',body:f});
      const dd=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(dd.err||'上传失败');
      me=me||{};me.avatar=dd.url;u.avatar=dd.url;
      refreshAv();
      const st2=$('#hp-av-st');if(st2){st2.className='hp-av-st ok';st2.textContent='已更新 · 即时生效'}
      toast('头像已更新');
    }catch(x){
      const st3=$('#hp-av-st');if(st3){st3.className='hp-av-st err';st3.textContent='上传失败：'+(x.message||'未知错误')}
      toast(x);
    }finally{const pv2=$('#hp-av-pv');if(pv2)pv2.classList.remove('busy')}
  };
  $('#hp-av-rm').onclick=async()=>{
    if(!(me&&me.avatar))return;
    if(!confirm('移除当前头像？移除后恢复为首字母样式。'))return;
    try{
      await api('me/avatar','DELETE');
      me.avatar='';u.avatar='';
      refreshAv();
      const st=$('#hp-av-st');if(st){st.className='hp-av-st';st.textContent='已移除 · 显示首字母'}
      toast('头像已移除');
    }catch(x){toast(x)}
  };
  $('#hp-cancel').onclick=()=>{box.innerHTML=''};
  $('#hp-save').onclick=async()=>{
    try{
      const feats=[...document.querySelectorAll('#hp-feat input:checked')].map(x=>+x.dataset.fid);
      if(feats.length>5)return toast('精选代表作最多 5 篇');
      await api('me/profile','POST',{nickname:$('#hp-nick').value,sign:$('#hp-sign').value});
      await api('me/homepage','POST',{bio:$('#hp-bio').value,banner:hpBanner,skills:$('#hp-skills').value,links:collectLinks(),
        notice:$('#hp-notice').value,theme:hpTheme,featured:feats,
        share_title:$('#hp-share-t').value,share_desc:$('#hp-share-d').value,
        show_activity:$('#hp-act').checked?1:0,allow_msg:$('#hp-msg').checked?1:0,gallery:hpGal});
      toast('已保存');await init();userPage(name);
    }catch(x){toast(x)}
  };
}
// ---- 专栏列表页 #/cols（④ 专栏前台入口：修复「后台新建专栏前台不显示」） ----
async function colsPage(){
  const cs=await api('columns');
  $('#app').innerHTML=`<aside class="side"><a href="#/">← 返回列表</a><a href="#/board">留言板</a><a href="#/about">关于我</a></aside><div class="art"><main>
  <div class="u-head"><h1>专栏</h1><p class="muted">系列连载与主题合集</p></div>
  <div class="col-grid">${cs.map(c=>`<a class="col-card" href="#/c/${c.id}"><b>${esc(c.name)}</b><small>${esc(c.intro||'暂无简介')}</small><span class="muted">共 ${c.n||0} 篇</span></a>`).join('')||'<p class="muted" style="padding:20px">还没有专栏，站长可以在后台创建。</p>'}</div>
  </main></div>`;
  $('#app').classList.remove('solo');
  setMeta('专栏','系列连载与主题合集','');
}
// ---- 关于我 + 友链 #/about（T7/T8） ----
async function aboutPage(){
  let aboutMd='',links=[];
  try{
    const s=await api('site');
    // about_md 经 settings 公开出口：GET /site 已带 site 字段？——用 /links + 私有约定 about 经 settings 读
  }catch(e){}
  try{links=await api('links')}catch(e){links=[]}
  try{
    const a=await api('about');
    aboutMd=a.md||'';
  }catch(e){aboutMd='';}
  $('#app').innerHTML=`<aside class="side"><a href="#/">← 返回列表</a><a href="#/board">留言板</a><a href="#/cols">专栏</a></aside><div class="art"><main>
   <div class="u-head"><h1>关于我</h1></div>
   <div class="md" id="md">${aboutMd?md(aboutMd):'<p class="muted">站长还没写自我介绍。</p>'}</div>
   <h3 style="margin:26px 0 10px;font-size:15px">友情链接</h3>
   <div class="link-grid">${links.map(l=>`<a class="link-card" href="${esc(safe(l.url))}" target="_blank" rel="noopener"><b>${esc(l.name)}</b><small>${esc(l.intro||'')}</small></a>`).join('')||'<p class="muted">暂无友链。</p>'}</div>
  </main></div>`;
  $('#app').classList.remove('solo');
  enhanceMd($('#md'));
  setMeta('关于我','关于站长与友情链接','');
}
// ---- 留言板 #/board（T12） ----
async function boardPage(page,append){
  const pg=page||1;
  let d={list:[],total:0,page:pg,size:20};
  try{d=await api('messages?page='+pg)}catch(e){}
  const oneMsg=x=>{
    const nm=x.nickname||x.name||'?';
    const av=x.avatar?`<img class="av" src="${esc(x.avatar)}" alt="">`:`<span class="av">${esc(nm[0])}</span>`;
    const mine=me&&x.uid==me.id;
    return `<div class="cm msg-item ${x.status=='pending'?'pending':''}" id="m${x.id}">${av}<b>${esc(nm)}</b>
      <span class="muted" style="font-size:12px">${D(x.ts)}${x.status=='pending'?(mine?' · 审核中，仅你可见':' · 审核中'):x.status=='rejected'?' · 已拒绝':''}</span>
      <div class="cbody">${esc(x.body).replace(/@([\p{L}\p{N}_]{2,20})/gu,(_,n)=>`<a class="mchip" href="#/u/${n}">@${n}</a>`)}</div>
      ${x.reply_body?`<div class="msg-reply"><b>站长回复</b> ${esc(x.reply_body)}${x.reply_ts?` <span class="muted">· ${D(x.reply_ts)}</span>`:''}</div>`:''}
    </div>`;
  };
  const moreHtml=d2=>((d2.page*d2.size)<d2.total?`<p style="text-align:center;margin:14px 0"><button class="btn" id="more-msg">加载更多</button></p>`:'');
  if(append){ // 追加模式：只往列表后接新页，保留已加载内容
    const box=document.getElementById('msg-list');
    const old=document.getElementById('more-msg');if(old)old.closest('p')?.remove();
    if(box)(d.list||[]).forEach(x=>box.insertAdjacentHTML('beforeend',oneMsg(x)));
    if(box&&moreHtml(d))box.insertAdjacentHTML('afterend',moreHtml(d));
    const more2=document.getElementById('more-msg');
    if(more2)more2.onclick=()=>boardPage(pg+1,true);
    return;
  }
  $('#app').innerHTML=`<aside class="side"><a href="#/">← 返回列表</a><a href="#/about">关于我</a><a href="#/cols">专栏</a></aside><div class="art"><main>
   <div class="u-head"><h1><span class="b-dot"></span>留言板</h1><p class="muted">想说的都可以写在这里，提交后经站长审核公开展示。</p></div>
   ${me?`<div class="mention-wrap note-card" style="margin-bottom:16px"><textarea id="mb" rows="3" maxlength="1000" placeholder="留言内容（支持 @提及，最多 5 人）"></textarea><div id="mdd"></div><div class="hp-btn-row"><button class="btn p nc-send" id="ms"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></svg>发表留言</button><span class="muted">先审后发，通过后所有人可见</span></div></div>`:'<p style="margin-bottom:16px"><button class="btn p" onclick="login()">登录后留言</button></p>'}
   <div class="list-card" id="msg-list">${(d.list||[]).map(oneMsg).join('')||`<div class="b-empty"><div class="be-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.1A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z"/></svg></div><b>还没有留言</b><small>来写下第一条，让这面墙热闹起来</small></div>`}</div>
   ${moreHtml(d)}
  </main></div>`;
  $('#app').classList.remove('solo');
  setMeta('留言板','留言交流，站长审核后展示','');
  const more=document.getElementById('more-msg');
  if(more)more.onclick=()=>boardPage(pg+1,true);
  const ms=document.getElementById('ms');
  if(ms)ms.onclick=async()=>{
    const ta=document.getElementById('mb');
    try{
      const r=await api('messages','POST',{body:ta.value});
      toast(r.pending?'已提交，审核通过后公开展示':'留言成功');
      boardPage(1);
    }catch(e){toast(e)}};
  setupMention(()=>{},0,'#mb');
}
// ---- 路由 ----
// 加载态 / 错误态：进路由先给反馈，失败渲染错误卡而非只 toast 留白
const showLoading=()=>{const el=$('#app');if(el)el.innerHTML='<div class="state-box"><div class="state-spin"></div><p class="muted">加载中…</p></div>'};
const renderErr=e=>{const msg=(e&&e.message)||'加载失败';const el=$('#app');
 if(el)el.innerHTML=`<div class="state-box"><div class="state-ic">⚠️</div><h3>${esc(msg)}</h3><p class="muted">请稍后重试，或返回首页继续浏览</p><p style="margin-top:14px"><a class="btn p" href="#/" style="display:inline-grid;padding:0 18px">返回首页</a> <button class="btn" onclick="route()">重试</button></p></div>`};
function route(){
  const raw=location.hash.slice(2),qs=raw.indexOf('?')>=0?raw.slice(raw.indexOf('?')+1):'';
  const pathPart=qs?raw.slice(0,raw.indexOf('?')):raw;
  const h=pathPart.split('/');
  // P3-2：畸形 hash（如 #/u/%）防 URIError 中断路由，解码失败按原文回退
  let a='';try{a=decodeURIComponent(h[1]||'')}catch(e){a=h[1]||''}
  const cId=+(new URLSearchParams(qs).get('c')||0);
  scrollTo(0,0);document.title=SITE.name||'技术分享站';
  const bar=document.getElementById('read-prog');if(bar)bar.style.width='0';
  const fab=document.getElementById('toc-fab');if(fab)fab.remove();
  if(h[0]=='v'){location.hash='#/';toast(a=='ok'?'邮箱验证成功，请登录':'验证链接无效或已过期，请登录后重发');if(a=='ok')login();return}
  showLoading();
  (h[0]=='p'?post(a,0,cId):h[0]=='t'?home(a):h[0]=='s'?home('',a):h[0]=='c'?columnPage(a,new URLSearchParams(qs).get('p')||1):h[0]=='cols'?colsPage():h[0]=='u'?userPage(a):h[0]=='reset'?reset(a):h[0]=='about'?aboutPage():h[0]=='board'?boardPage(1):h[0]=='fav'?(me?home('','',1):(login(),home())):h[0]=='hot'?home('','','',1):home()).catch(e=>{console.error('ROUTE-ERR:',e);renderErr(e);toast(e)})}
async function reset(tk){$('#app').innerHTML='<div style="max-width:400px;margin:0 auto;padding:40px 0"><div class="card" style="padding:26px"><h2 style="margin:0 0 6px;font-size:19px">设置新密码</h2><p class="muted" style="margin:0 0 18px">请设置一个至少 8 位的新密码</p><p><input id="n1" type="password" placeholder="新密码（至少 8 位）"></p><p><input id="n2" type="password" placeholder="再输入一次"></p><div class="hp-btn-row" style="margin-top:16px"><button class="btn p" id="rb">确认修改</button></div></div></div>';
 $('#app').classList.add('solo');
 $('#rb').onclick=async()=>{if($('#n1').value!=$('#n2').value)return toast('两次输入的密码不一致');try{await api('reset','POST',{token:tk,pw:$('#n1').value});toast('密码已修改，请重新登录');location.hash='#/';await init();login()}catch(e){toast(e)}}}
document.onclick=e=>{const t=e.target.closest('.tag'),rk=e.target.closest('.rank .row'),ct=e.target.closest('.col-tag'),c=e.target.closest('.post'),h=e.target.closest('[data-h]');
 if(t)location.hash=t.dataset.t?'#/t/'+encodeURIComponent(t.dataset.t):'#/';else if(rk)location.hash='#/p/'+rk.dataset.id;else if(ct){e.preventDefault();location.hash='#/c/'+ct.dataset.cid}else if(c)location.hash='#/p/'+c.dataset.id;else if(h){e.preventDefault();const el=document.getElementById(h.dataset.h);if(el)el.scrollIntoView({behavior:'smooth'})}};
// K1：Esc 统一关闭浮层（通知面板 → 搜索层 → 登录/赞赏弹窗，一次关一层）
addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  const np=document.getElementById('npanel');if(np){np.remove();return}
  const sl=document.getElementById('search-layer');if(sl&&sl.classList.contains('open')){sl.classList.remove('open');return}
  const mk=document.querySelector('.mask');if(mk)mk.remove();
});
// K2：列表键盘可达（Enter/Space 触发已聚焦的 .post/.rank .row/.tag/.np-item）
addEventListener('keydown',e=>{
  if(e.key!=='Enter'&&e.key!==' ')return;
  const t=e.target;
  if(!t||!t.closest||t.matches&&t.matches('input,textarea,select,button,a'))return;
  const el=t.closest('.post,.rank .row,.tag,.np-item');
  if(el&&el.getAttribute('tabindex')!=null){e.preventDefault();el.click()}
});
addEventListener('hashchange',route);
applyHljsTheme();
// 移动端搜索层（≤880px 图标展开全宽搜索）+ 顶栏搜索全局绑定（任何路由落地都可搜索）
(function(){
  const bindSearch=(formId,inputId)=>{
    const f=document.getElementById(formId);if(!f)return;
    f.onsubmit=e=>{e.preventDefault();const v=document.getElementById(inputId).value.trim();location.hash=v?'#/s/'+encodeURIComponent(v):'#/';const layer=document.getElementById('search-layer');if(layer)layer.classList.remove('open')};
  };
  bindSearch('nav-sf','nav-q');bindSearch('sl-sf','sl-q');
  const tog=document.getElementById('ms-toggle'),layer=document.getElementById('search-layer');
  if(!tog||!layer)return;
  tog.onclick=()=>layer.classList.toggle('open');
  const cl=document.getElementById('sl-close');if(cl)cl.onclick=()=>layer.classList.remove('open');
})();
init().then(route).catch(e=>{console.error('BOOT-ERR:',e);route()});

// ── 背景：极淡的暖色光斑 ───────
(function(){
  const c=document.getElementById('canvas-bg'); if(!c) return;
  const ctx=c.getContext('2d');
  let w,h,blobs=[];
  const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const dark=()=>document.documentElement.dataset.theme!=='light';
  function resize(){w=c.width=innerWidth;h=c.height=innerHeight;build()}
  function build(){
    blobs=[];
    const n = innerWidth<760 ? 3 : 5;
    for(let i=0;i<n;i++){
      blobs.push({
        x:Math.random()*w, y:Math.random()*h,
        r:180+Math.random()*260,
        vx:(Math.random()-.5)*.12, vy:(Math.random()-.5)*.12,
        a:.030+Math.random()*.028,
        ph:Math.random()*Math.PI*2
      });
    }
  }
  resize(); addEventListener('resize',resize);
  function anim(){
    ctx.clearRect(0,0,w,h);
    const isDark=dark();
    blobs.forEach(b=>{
      b.x+=b.vx; b.y+=b.vy; b.ph+=.004;
      if(b.x<-b.r) b.x=w+b.r; if(b.x>w+b.r) b.x=-b.r;
      if(b.y<-b.r) b.y=h+b.r; if(b.y>h+b.r) b.y=-b.r;
      const r=b.r*(1+Math.sin(b.ph)*.05);
      const g=ctx.createRadialGradient(b.x,b.y,0,b.x,b.y,r);
      if(isDark){
        g.addColorStop(0,`rgba(224,164,88,${b.a})`);
        g.addColorStop(.5,`rgba(184,128,47,${b.a*.55})`);
        g.addColorStop(1,'rgba(120,80,30,0)');
      }else{
        g.addColorStop(0,`rgba(200,150,90,${b.a*.8})`);
        g.addColorStop(1,'rgba(200,150,90,0)');
      }
      ctx.fillStyle=g;
      ctx.beginPath(); ctx.arc(b.x,b.y,r,0,Math.PI*2); ctx.fill();
    });
    if(!reduce) requestAnimationFrame(anim);
  }
  anim();
})();

// ── 卡片悬停微倾 ───────────────
(function(){
  document.addEventListener('mousemove',e=>{
    const card=e.target.closest('.card-3d'); if(!card) return;
    const inner=card.querySelector('.inner'); if(!inner) return;
    const b=card.getBoundingClientRect();
    const px=(e.clientX-b.left)/b.width-.5;
    const py=(e.clientY-b.top)/b.height-.5;
    card.classList.add('tilt');
    inner.style.transform=`rotateX(${-py*4}deg) rotateY(${px*5}deg)`;
  },{passive:true});
  document.addEventListener('mouseout',e=>{
    const card=e.target.closest('.card-3d'); if(!card) return;
    if(card.contains(e.relatedTarget)) return;
    const inner=card.querySelector('.inner'); if(!inner) return;
    card.classList.remove('tilt'); inner.style.transform='';
  },{passive:true});
})();

// ── 列表入场动画：由 app.css 的 rise/riseSoft 承担（.post/.art>main/.cm 均已挂动画） ──
