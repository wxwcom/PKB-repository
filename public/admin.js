// 管理后台脚本（T7）：PDF 导入修复 / 草稿自动保存 / 品牌闭环 / 关于友链 / 治理 UI / 敏感词 / 专栏 / 留言审核
document.documentElement.dataset.theme=localStorage.t||'light';
(function(){const dark=document.documentElement.dataset.theme=='dark';
 const l=document.getElementById('hljs-light'),d=document.getElementById('hljs-dark');
 if(l)l.disabled=dark;if(d)d.disabled=!dark;})();
let me,tab='posts',cst='pending',mst='pending',SITE=null,TR=document.documentElement;
const paintAdminLogo=()=>{const s=document.getElementById('alogo');if(s)s.innerHTML=SITE&&SITE.logo?'<img class="logo-img" src="'+SITE.logo+'" alt="logo">':'<i>&lt;/&gt;</i>'};
const R=h=>$('#main').innerHTML=h;
const v=id=>{const el=document.getElementById(id);return el?el.value.trim():''};
async function init(){stopDraft();me=(await api('me')).user;if(!SITE){try{SITE=await api('site')}catch(e){SITE={}}}
 if(!me||me.role=='user'){$('#root').innerHTML=`<div class="mask" style="background:rgba(4,6,11,.55)"><div class="auth">
  <div class="badge">${SITE&&SITE.logo?'<img class="logo-img" style="width:100%;height:100%;object-fit:cover;border-radius:15px" src="'+SITE.logo+'">':'&lt;/&gt;'}</div>
  <h2>后台登录</h2>
  <p class="sub">${me?'当前账号没有后台权限，请用管理员账号登录':'请输入管理员账号'}</p>
  <div class="field"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.4-3.6 4.2-5.4 7.5-5.4s6.1 1.8 7.5 5.4"/></svg><input id="un" placeholder="用户名"></div>
  <div class="field"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4.5" y="10" width="15" height="10" rx="2.4"/><path d="M8 10V7.6a4 4 0 0 1 8 0V10"/></svg><input id="pw" type="password" placeholder="密码"></div>
  <button class="go" id="go">登 录</button>
  <p class="foot"><a href="/">返回前台</a></p>
 </div></div>`;
  $('#go').onclick=async()=>{try{await api('login','POST',{name:$('#un').value,pw:$('#pw').value});init()}catch(e){toast(e)}};return}
 const n=(await api('admin/comments?status=pending')).length;
 const isAdmin=me.role=='admin';
 $('#root').innerHTML=`<div class="bar"><div class="w"><span class="logo"><span id="alogo"><i>&lt;/&gt;</i></span> 管理后台</span>${[['dash','仪表盘'],['posts','文章'],['cm','评论审核'+(n?` (${n})`:'')],['msg','留言审核'],['files','附件'],['acct','账号'],...(isAdmin?[['col','专栏'],['words','敏感词'],['us','成员'],['st','站点设置'],['mail','邮件配置']]:[])].map(([k,v2])=>`<a href="#" data-k="${k}" style="${tab==k?'font-weight:700':''}">${v2}</a>`).join('')}<a href="#" id="ath" aria-label="切换明暗主题">${TR.dataset.theme=='dark'?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'}</a><a href="/">查看前台</a><span class="muted">${esc(me.name)}</span></div></div><div class="w" id="main" style="padding-top:22px;padding-bottom:40px"></div>`;
 paintAdminLogo();
 const ath=document.getElementById('ath');
 if(ath)ath.onclick=e=>{e.preventDefault();localStorage.t=TR.dataset.theme=='dark'?'light':'dark';location.reload()};
 ({dash:dash,posts:list,cm:cms,msg:msgs,us:users,st:settings,mail:mailCfg,files:files,col:cols,words:words,acct:acct}[tab]||list)().catch(toast)}
document.onclick=e=>{const a=e.target.closest('[data-k]');if(a){e.preventDefault();tab=a.dataset.k;init()}};
// ═══ 账号安全（① 后台自助改密；.env ADMIN_PASSWORD 为重启覆盖通道） ═══
async function acct(){
  R(`<div class="card" style="padding:20px;max-width:520px">
  <b>账号安全</b>
  <p class="muted" style="margin:6px 0 14px">当前登录：<b>${esc(me.name)}</b>（${me.role=='admin'?'站长':me.role=='mod'?'版主':'成员'}）· 修改密码后其他登录会话会被强制退出，当前会话保留</p>
  <p><input id="pw-old" type="password" placeholder="当前密码" autocomplete="current-password"></p>
  <p><input id="pw-n1" type="password" placeholder="新密码（至少 8 位）" autocomplete="new-password"></p>
  <p><input id="pw-n2" type="password" placeholder="再输入一次新密码" autocomplete="new-password"></p>
  <p style="margin-top:12px"><button class="btn p" id="pw-go">修改密码</button></p>
  <p class="muted" style="font-size:12px;line-height:1.7">站长备用通道：.env 设置 ADMIN_PASSWORD 后重启服务，admin 密码会被重置为该值（兼作找回）。<b>自助改密后请从 .env 移除该变量</b>，否则下次重启会覆盖你刚改的密码。</p>
  </div>`);
  const go=document.getElementById('pw-go');
  if(go)go.onclick=async()=>{
    try{
      const n1=document.getElementById('pw-n1').value,n2=document.getElementById('pw-n2').value;
      if(n1!==n2)return toast('两次输入的新密码不一致');
      await api('me/password','POST',{old:document.getElementById('pw-old').value,pw:n1});
      toast('密码已修改，其他登录会话已退出');
      document.getElementById('pw-old').value='';document.getElementById('pw-n1').value='';document.getElementById('pw-n2').value='';
    }catch(x){toast(x)}
  };
}
// ═══ 文章列表 ═══
async function list(){const ps=await api('posts?all=1');
 R(`<p><button class="btn p" onclick="edit()">＋ 新建文章</button></p><div class="card" style="overflow:auto"><table class="tb"><tr><th>标题<th>状态<th>阅读<th>收藏<th>日期<th style="width:190px">操作</tr>${ps.map(p=>`<tr><td>${p.pin?'📌 ':''}${esc(p.title)}<td>${p.status=='pub'?'<span class="chip-st ok">已发布</span>':'<span class="chip-st pending">草稿</span>'}<td class="num">${p.views}<td class="num">${p.fav}<td>${D(p.ts)}<td style="white-space:nowrap"><button class="btn" onclick="edit(${p.id})">编辑</button> <button class="btn" onclick="pinT(${p.id})">${p.pin?'取消置顶':'置顶'}</button> <button class="btn d" onclick="del(${p.id})">删除</button>`).join('')}</table></div>`)}
const del=async id=>{if(confirm('删除后不可恢复，确定？'))try{await api('admin/posts/'+id,'DELETE');init()}catch(e){toast(e)}};
const pinT=async id=>{try{await api('admin/posts/'+id+'/pin','POST');init()}catch(e){toast(e)}};
const up=f=>new Promise((ok,no)=>{const x=new XMLHttpRequest();x.open('POST','/api/admin/upload?name='+encodeURIComponent(f.name));x.upload.onprogress=e=>$('#ps').textContent=`上传 ${f.name} ${Math.round(e.loaded/e.total*100)}%`;x.onload=()=>{const d=JSON.parse(x.responseText||'{}');x.status==200?(toast('上传完成'),ok(d.md)):no(d.err||'上传失败')};x.onerror=()=>no('网络错误');x.send(f)});
// 草稿自动保存（T7 P1-17）：15s 定时 + 离开前存 localStorage，按文章 id 分键
const draftKey=id=>'draft:'+(id||'new');
function saveDraft(id){const bd=$('#bd');if(!bd)return;try{localStorage.setItem(draftKey(id),JSON.stringify({body:bd.value,title:v('ti'),tags:v('tg'),summary:v('sm'),ts:Date.now()}))}catch(e){}}
function clearDraft(id){try{localStorage.removeItem(draftKey(id))}catch(e){}}
function loadDraft(id){try{const s=localStorage.getItem(draftKey(id));return s?JSON.parse(s):null}catch(e){return null}}
// ═══ 编辑器（含 PDF 导入 / 草稿 / 修订入口） ═══
// P2-4：草稿定时器/离开钩子挂模块级，进出编辑器先清理，防止反复进入累积 setInterval 与 beforeunload
let draftTimer=null,draftBye=null;
const stopDraft=()=>{if(draftTimer){clearInterval(draftTimer);draftTimer=null}if(draftBye){removeEventListener('beforeunload',draftBye);draftBye=null}};
async function edit(id){const p=id?await api('posts/'+id+'?nv=1'):{title:'',tags:'',summary:'',body:'',status:'pub'};
 const csl=await api('columns').catch(()=>[]); // ④ 专栏下拉（公开接口，mod 也可用）
 stopDraft(); // 先清上一次的定时器/监听（返回、切 tab、重复进入都会走到这）
 R(`<div class="card" style="padding:20px">
 <div id="draft-bar"></div>
 <p><input id="ti" placeholder="标题" value="${esc(p.title)}"></p><p style="display:flex;gap:10px"><input id="tg" placeholder="标签，用逗号或空格分隔" value="${esc((p.tags||'').replace(/,/g,' '))}"><select id="stt" style="width:150px;flex:0 0 150px"><option value="pub">发布<option value="draft" ${p.status=='draft'?'selected':''}>草稿</select><select id="pcol" style="width:170px;flex:0 0 170px" title="归属专栏"><option value="">无专栏</option>${(csl||[]).map(c=>`<option value="${c.id}" ${p.column_id==c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></p><p><input id="sm" placeholder="一句话摘要（显示在列表卡片上）" value="${esc(p.summary||'')}"></p>
<p style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><label class="btn">导入 .md 文件<input id="fm" type="file" accept=".md,.markdown,.txt" hidden></label><label class="btn">导入 PDF 笔记<input id="fp" type="file" accept=".pdf" hidden></label><label class="btn">插入图片 / 视频 / 附件<input id="fu" type="file" multiple hidden></label><span class="muted" id="ps">支持 zip、exe、apk 等任意文件，单个上限 2GB</span></p>
<div class="ed" style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><textarea id="bd" style="height:60vh;font:13px/1.6 ui-monospace,Consolas,monospace">${esc(p.body||'')}</textarea><div class="md card" id="pv" style="padding:12px 18px;height:60vh;overflow:auto"></div></div>
<div class="hp-btn-row" style="margin-top:16px"><button class="btn p" id="sv">保存</button><button class="btn" onclick="init()">返回</button>${id?`<button class="btn" id="rev-btn">修订历史</button>`:''}</div>
<div id="rev-box"></div></div>`);
 const bd=$('#bd'),pv=()=>{$('#pv').innerHTML=md(bd.value);enhanceMd($('#pv'))};bd.oninput=pv;pv();
 // 草稿恢复提示条
 const draft=loadDraft(id);
 if(draft&&draft.body&&draft.body!==bd.value&&(!p.upd||draft.ts>p.upd*1000)){
  $('#draft-bar').innerHTML=`<div class="draft-bar">发现本地草稿（${new Date(draft.ts).toLocaleString()}）<button class="btn p" id="dr-yes" style="height:28px;padding:0 12px">恢复</button> <button class="btn d" id="dr-no" style="height:28px;padding:0 12px">丢弃</button></div>`;
  $('#dr-yes').onclick=()=>{bd.value=draft.body;$('#ti').value=draft.title||$('#ti').value;$('#tg').value=draft.tags||$('#tg').value;$('#sm').value=draft.summary||$('#sm').value;pv();$('#draft-bar').innerHTML='';toast('已恢复本地草稿')};
  $('#dr-no').onclick=()=>{clearDraft(id);$('#draft-bar').innerHTML='';toast('已丢弃本地草稿')};
 }
 // 定时自动保存 + 离开页面前保存
 draftTimer=setInterval(()=>saveDraft(id),15000);
 draftBye=()=>saveDraft(id);
 addEventListener('beforeunload',draftBye);
 // 导入 .md
 $('#fm').onchange=async e=>{const f=e.target.files[0];if(!f)return;const t=await f.text();bd.value=t;if(!$('#ti').value)$('#ti').value=(t.match(/^#\s+(.+)/m)||[,f.name.replace(/\.\w+$/,'')])[1];pv()};
 $('#fu').onchange=async e=>{for(const f of e.target.files){try{bd.setRangeText('\n'+await up(f)+'\n',bd.selectionStart,bd.selectionEnd,'end');pv()}catch(x){toast(x)}}$('#ps').textContent='已插入到光标处'};
 // PDF 导入（T7 P0-5 修复：事件绑定在顶层，与保存按钮解耦；vendor/pdfjs legacy 构建）
 $('#fp').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  $('#ps').textContent='正在解析 PDF…';
  try{
   const upr=await new Promise((ok,no)=>{const x=new XMLHttpRequest();
    x.open('POST','/api/admin/pdf?name='+encodeURIComponent(f.name));
    x.onload=()=>{try{const d=JSON.parse(x.responseText||'{}');x.status==200?ok(d):no(d.err||'上传失败')}catch(_){no('解析失败')}};x.onerror=()=>no('网络错误');x.send(f)});
   const pdfjs=await import('/vendor/pdfjs/pdf.mjs');
   if(pdfjs.GlobalWorkerOptions)pdfjs.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/pdf.worker.mjs';
   const doc=await pdfjs.getDocument({url:upr.url}).promise;
   let mdtxt='';const total=doc.numPages;
   for(let i=1;i<=total;i++){
    const page=await doc.getPage(i),tc=await page.getTextContent();
    const lines=tc.items.map(it=>it.str).join('\n');
    mdtxt+=lines.replace(/\n{3,}/g,'\n\n').trim()+'\n\n---\n\n';
    $('#ps').textContent='解析中 '+i+'/'+total+' 页';
   }
   mdtxt=mdtxt.replace(/---\n\n$/,'');
   bd.value=mdtxt;
   if(!$('#ti').value)$('#ti').value=f.name.replace(/\.pdf$/i,'');
   if(!$('#sm').value)$('#sm').value='从 '+f.name+' 导入的 '+total+' 页笔记';
   pv();toast('PDF 已导入（'+total+' 页）');
  }catch(x){toast(x);$('#ps').textContent='PDF 解析失败：'+(x.message||x)}
 };
 // 修订历史入口（复用 T5 前台组件形态）
 const rb=document.getElementById('rev-btn');
 if(rb)rb.onclick=async()=>{
  const box=$('#rev-box');
  if(box.dataset.open){box.dataset.open='';box.innerHTML='';return}
  try{
   const revs=await api(`posts/${id}/revisions`);
   box.dataset.open='1';
   box.innerHTML=`<div class="rev-list"><b>修订历史（最近 50 条）</b>${revs.map(r=>`<div class="rev-item"><span>rev ${r.rev} · ${D(r.ts)}</span><button data-rev="${r.rev}">回滚到此版本</button></div>`).join('')||'<p class="muted">暂无历史</p>'}</div>`;
   box.querySelectorAll('[data-rev]').forEach(btn=>btn.onclick=async()=>{
    if(!confirm('回滚到 rev '+btn.dataset.rev+'？当前内容会先存为新版本。'))return;
    try{await api(`posts/${id}/revisions/${btn.dataset.rev}/rollback`,'POST');toast('已回滚');clearDraft(id);edit(id)}catch(e){toast(e)}});
  }catch(e){toast(e)}};
 $('#sv').onclick=async()=>{try{
   const r=await api('admin/posts','POST',{id,title:$('#ti').value,tags:$('#tg').value,summary:$('#sm').value,body:bd.value,status:$('#stt').value,column_id:$('#pcol').value||null});
   stopDraft();clearDraft(id);
   toast('已保存');edit(r.id)}catch(x){toast(x)}};
}
// ═══ 仪表盘 ═══
async function dash(){
 const s=await api('admin/stats');
 const K=(l,v2,sub)=>`<div class="kpi"><small>${l}</small><b>${v2}</b>${sub?`<span class="delta ${sub.up?'up':'down'}">${sub.t}</span>`:''}</div>`;
 R(`<div class="kpi-row">
  ${K('文章总数',s.posts,{t:s.pub+' 已发布',up:1})}
  ${K('评论总数',s.comments,s.pending?`<span class="delta down" style="color:var(--ad-amber)">${s.pending} 待审</span>`:'')}
  ${K('用户总数',s.users,{t:'+'+s.usersNew+' 本周',up:1})}
  ${K('今日新文阅读',s.viewsToday)}
 </div>
 <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
  <div class="card"><h3 style="margin:0 0 10px;font-size:15px">🔥 热门文章</h3>
   <table class="tb"><tr><th>标题<th class="num">阅读<th>发布</tr>
   ${s.hot.map(x=>`<tr><td><a href="/#/p/${x.id}" target="_blank">${esc(x.title)}</a><td class="num">${x.views}<td>${D(x.ts)}`).join('')}</table></div>
  <div class="card"><h3 style="margin:0 0 10px;font-size:15px">🆕 最新发布</h3>
   <table class="tb"><tr><th>标题<th class="num">阅读<th>发布</tr>
   ${s['new'].map(x=>`<tr><td><a href="/#/p/${x.id}" target="_blank">${esc(x.title)}</a><td class="num">${x.views}<td>${D(x.ts)}`).join('')}</table></div>
 </div>`);
}
// ═══ 邮件配置 ═══
async function mailCfg(){
 const c=await api('admin/smtp');
 R(`<div class="card" style="max-width:560px">
  <h3 style="margin:0 0 6px;font-size:16px">邮件通知配置</h3>
  <p class="muted" style="margin:0 0 16px;font-size:13px">有人发表评论时，系统给作者和审核员发送邮件。未配置时只打印控制台。推荐用 QQ 邮箱授权码。</p>
  <label style="display:block;font-size:12.5px;color:var(--m);margin-bottom:4px">SMTP 服务器</label>
  <input id="sm-h" placeholder="smtp.qq.com" value="${esc(c.host||'')}" style="width:100%;margin-bottom:10px">
  <label style="display:block;font-size:12.5px;color:var(--m);margin-bottom:4px">端口</label>
  <input id="sm-p" placeholder="465" value="${esc(c.port||'')}" style="width:100%;margin-bottom:10px">
  <label style="display:block;font-size:12.5px;color:var(--m);margin-bottom:4px">账号</label>
  <input id="sm-u" placeholder="xxx@qq.com" value="${esc(c.user||'')}" style="width:100%;margin-bottom:10px">
  <label style="display:block;font-size:12.5px;color:var(--m);margin-bottom:4px">密码 / 授权码</label>
  <input id="sm-w" type="password" placeholder="留空则不修改" value="" style="width:100%;margin-bottom:10px">
  <label style="display:block;font-size:12.5px;color:var(--m);margin-bottom:4px">发件人显示</label>
  <input id="sm-f" placeholder="${esc(SITE.name||'技术分享站')} <xxx@qq.com>" value="${esc(c.from||'')}" style="width:100%;margin-bottom:16px">
  <div style="display:flex;gap:10px;align-items:center">
   <button class="btn p" id="sm-save">保存配置</button>
   <input id="sm-test" placeholder="测试收件邮箱" style="flex:1;height:38px;padding:0 12px;border-radius:8px;border:1px solid var(--line)">
   <button class="btn" id="sm-go">发测试邮件</button>
  </div>
  <p class="muted" id="sm-msg" style="margin:10px 0 0;font-size:12px"></p>
 </div>`);
 document.getElementById('sm-save').onclick=async()=>{
  const d={host:v('sm-h'),port:v('sm-p'),user:v('sm-u'),from:v('sm-f')};
  const w=document.getElementById('sm-w').value;if(w)d.pass=w;
  try{await api('admin/smtp','POST',d);toast('SMTP 配置已保存')}catch(e){toast(e)}};
 document.getElementById('sm-go').onclick=async()=>{
  const d={host:v('sm-h'),port:v('sm-p'),user:v('sm-u'),from:v('sm-f'),to:v('sm-test')};
  const w=document.getElementById('sm-w').value;if(w)d.pass=w;
  try{await api('admin/smtp','POST',d);
   const r=await api('admin/smtp/test','POST',{to:v('sm-test')});
   toast(r.ok?'测试邮件已发送 ✓':'发送失败');
   const msg=document.getElementById('sm-msg');if(msg)msg.textContent=r.ok?'测试邮件已发送，收件箱查收':'';
  }catch(e){toast(e)}};
}
// ═══ 附件管理 ═══
async function files(){
 const list2=await api('admin/uploads');
 const sz=n=>n>2**20?(n/2**20).toFixed(1)+' MB':(n/1024).toFixed(0)+' KB';
 R(`<div class="card">
  <h3 style="margin:0 0 6px;font-size:16px">附件管理（${list2.length} 个文件）</h3>
  <p class="muted" style="margin:0 0 14px;font-size:13px">文章图片、上传的附件都在这里。删除后引用它的文章图片会失效。</p>
  <table class="tb"><tr><th>文件名<th class="num">大小<th>时间<th></tr>
  ${list2.map(f=>`<tr><td><a href="/uploads/${encodeURIComponent(f.name)}" target="_blank">${esc(f.name)}</a><td class="num">${sz(f.size)}<td>${D(f.ts)}<td><button class="btn d" onclick="delFile('${esc(f.name)}')">删除</button>`).join('')}
  </table>
  ${list2.length?'':'<p class="muted" style="text-align:center;padding:20px 0">还没有附件</p>'}
 </div>`);
}
const delFile=async n=>{if(confirm('删除 '+n+'？'))try{await api('admin/uploads/'+encodeURIComponent(n),'DELETE');files()}catch(e){toast(e)}};
// ═══ 评论审核 ═══
async function cms(){const c=await api('admin/comments?status='+cst);
 R(`<p><select id="cf" style="width:140px">${[['pending','待审核'],['ok','已通过'],['rejected','已拒绝']].map(([k,v2])=>`<option value="${k}" ${k==cst?'selected':''}>${v2}`).join('')}</select></p>${c.map(x=>`<div class="card" style="padding:14px 18px;margin-bottom:10px"><div class="muted"><b>${esc(x.name)}</b> 评论于《${esc(x.title)}》 ${D(x.ts)}</div><p style="white-space:pre-wrap">${esc(x.body)}</p>${x.status!='ok'?`<button class="btn p" onclick="cs(${x.id},'ok')">通过</button> `:''}${x.status!='rejected'?`<button class="btn" onclick="cs(${x.id},'rejected')">拒绝</button> `:''}<button class="btn d" onclick="cs(${x.id})">删除</button></div>`).join('')||'<p class="muted">没有评论。</p>'}`);
 $('#cf').onchange=e=>{cst=e.target.value;cms()}}
const cs=async(id,s)=>{try{if(s)await api('admin/comments/'+id,'POST',{status:s});else if(confirm('确定删除这条评论？'))await api('admin/comments/'+id,'DELETE');init()}catch(e){toast(e)}};
// ═══ 留言板审核（T7-9 + T12） ═══
async function msgs(){const c=await api('admin/messages?status='+mst);
 R(`<p><select id="mf" style="width:140px">${[['pending','待审核'],['ok','已通过'],['rejected','已拒绝'],['','全部']].map(([k,v2])=>`<option value="${k}" ${k==mst?'selected':''}>${v2}`).join('')}</select></p>${c.map(x=>`<div class="card" style="padding:14px 18px;margin-bottom:10px"><div class="muted"><b>${esc(x.nickname||x.name)}</b> 留言于 ${D(x.ts)} ${x.status=='pending'?'<span class="chip-st pending">待审</span>':x.status=='ok'?'<span class="chip-st ok">已通过</span>':'<span class="chip-st">已拒绝</span>'}</div><p style="white-space:pre-wrap">${esc(x.body)}</p>
   ${x.reply_body?`<div class="msg-reply"><b>站长回复</b> ${esc(x.reply_body)}</div>`:''}
   <p style="margin:8px 0 0"><input id="mr-${x.id}" placeholder="站长回复…" style="width:60%;height:32px;padding:0 10px;border:1px solid var(--line);border-radius:8px"> <button class="btn" onclick="msgReply(${x.id})">回复</button>
   ${x.status!='ok'?`<button class="btn p" onclick="msgSet(${x.id},'ok')">通过</button>`:''}${x.status!='rejected'?`<button class="btn" onclick="msgSet(${x.id},'rejected')">拒绝</button>`:''}</p></div>`).join('')||'<p class="muted">没有留言。</p>'}`);
 $('#mf').onchange=e=>{mst=e.target.value;msgs()}}
const msgSet=async(id,s)=>{try{await api('admin/messages/'+id,'POST',{status:s});msgs()}catch(e){toast(e)}};
const msgReply=async id=>{const b=document.getElementById('mr-'+id).value;if(!b)return toast('请输入回复内容');try{await api('admin/messages/'+id+'/reply','POST',{body:b});toast('已回复');msgs()}catch(e){toast(e)}};
// ═══ 专栏管理（T7-7） ═══
async function cols(){
 const cs2=await api('admin/columns');
 R(`<div class="card" style="padding:16px;margin-bottom:16px"><b>新建专栏</b><p style="display:flex;gap:10px;flex-wrap:wrap"><input id="cn" placeholder="专栏名称" style="width:200px"><input id="ci" placeholder="简介" style="width:280px"><input id="cso" placeholder="排序（数字越小越靠前）" value="0" style="width:160px"><button class="btn p" onclick="colNew()">新建</button></p></div>
  <div class="card" style="overflow:auto"><table class="tb"><tr><th>名称<th>简介<th class="num">排序<th></tr>${cs2.map(x=>`<tr><td><b>${esc(x.name)}</b><td>${esc(x.intro||'')}<td class="num">${x.sort}<td><button class="btn d" onclick="colDel(${x.id})">删除</button>`).join('')||'<tr><td colspan="4" class="muted">暂无专栏'}</table></div>`);
}
const colNew=async()=>{const name=v('cn');if(!name)return toast('请填写专栏名称');try{await api('admin/columns','POST',{name,intro:v('ci'),sort:+v('cso')||0});toast('已创建');cols()}catch(e){toast(e)}};
const colDel=async id=>{if(confirm('删除专栏（文章不会被删）？'))try{await api('admin/columns/'+id,'DELETE');cols()}catch(e){toast(e)}};
// ═══ 敏感词管理（T7-6） ═══
async function words(){
 const ws=await api('admin/words');
 const cur=(SITE&&SITE.sw_action)||'reject';
 R(`<div class="card" style="padding:16px;margin-bottom:16px"><b>添加敏感词</b><p style="display:flex;gap:10px"><input id="wn" placeholder="敏感词" style="width:220px"><button class="btn p" onclick="wordAdd()">添加</button></p>
  <p class="muted">命中处置策略（与站点设置联动）： <select id="sw-act" style="width:140px"><option value="reject" ${cur=='reject'?'selected':''}>直接拒绝<option value="pending" ${cur=='pending'?'selected':''}>转待审核</select> <button class="btn" onclick="swSave()">保存策略</button></p></div>
  <div class="card"><table class="tb"><tr><th>敏感词<th></tr>${ws.map(x=>`<tr><td>${esc(x.word)}<td><button class="btn d" onclick="wordDel(${x.id})">删除</button>`).join('')||'<tr><td class="muted">暂无敏感词'}</table></div>`);
}
const wordAdd=async()=>{const w=v('wn');if(!w)return toast('请填写敏感词');try{await api('admin/words','POST',{word:w});toast('已添加');words()}catch(e){toast(e)}};
const wordDel=async id=>{try{await api('admin/words/'+id,'DELETE');words()}catch(e){toast(e)}};
const swSave=async()=>{try{await api('admin/site','POST',{sw_action:document.getElementById('sw-act').value});SITE.sw_action=document.getElementById('sw-act').value;toast('处置策略已保存')}catch(e){toast(e)}};
// ═══ 站点设置（含品牌 / 关于我 / 友链） ═══
async function settings(){if(!SITE)SITE=await api('site');
 let aboutMd='';try{aboutMd=(await api('about')).md||''}catch(e){}
 let links=[];try{links=await api('admin/links')}catch(e){links=[]}
 R(`<div class="card" style="max-width:560px;padding:22px">
  <h2 style="margin:0 0 4px;font-size:18px">站点设置</h2>
  <p class="muted" style="margin:0 0 18px">Logo 显示在顶栏与右栏站点卡，建议 128×128 以上 PNG/SVG，小于 2MB。站点名称全站生效（顶栏/标题/页脚/邮件主题）。</p>
  <div style="display:flex;align-items:center;gap:14px;margin-bottom:14px">
   <span id="logo-prev" style="width:56px;height:56px;border-radius:12px;display:grid;place-items:center;background:var(--ac-bg);color:var(--ac-h);font:800 15px/1 ui-monospace,Consolas,monospace;border:1px solid var(--line);overflow:hidden">${SITE.logo?`<img src="${SITE.logo}" style="width:100%;height:100%;object-fit:cover">`:'&lt;/&gt;'}</span>
   <div style="flex:1">
    <div style="display:flex;gap:8px;flex-wrap:wrap">
     <label class="btn p" style="cursor:pointer">上传新 Logo<input id="lf" type="file" accept=".png,.jpg,.jpeg,.gif,.webp,.svg" hidden></label>
     ${SITE.logo?'<button class="btn d" id="lr">恢复默认</button>':''}
    </div>
    <p class="muted" id="ls" style="margin:8px 0 0"></p>
   </div>
  </div>
  <div style="border-top:1px solid var(--line-2);padding-top:16px;margin:14px 0">
   <h3 style="margin:0 0 12px;font-size:15px">站点信息</h3>
   <label style="display:block;font-size:12.5px;color:var(--m);margin-bottom:4px">站点名称（顶栏 + 浏览器标签 + 邮件主题后缀）</label>
   <input id="cf-name" maxlength="60" value="${esc(SITE.name||'')}" style="width:100%;margin-bottom:10px" placeholder="技术分享站">
   <label style="display:block;font-size:12.5px;color:var(--m);margin-bottom:4px">横幅副标题（首页大卡一句话介绍）</label>
   <input id="cf-desc" maxlength="200" value="${esc(SITE.desc||'')}" style="width:100%;margin-bottom:10px" placeholder="教程、工具与资源下载，持续更新。">
   <label style="display:block;font-size:12.5px;color:var(--m);margin-bottom:4px">页脚文案</label>
   <input id="cf-foot" maxlength="100" value="${esc(SITE.foot||'')}" style="width:100%;margin-bottom:12px" placeholder="内容由站长整理分享">
   <button class="btn p" id="cf-save" style="height:34px">保存站点信息</button>
   <span class="muted" id="cf-msg" style="font-size:12px;margin-left:10px"></span>
  </div>
  <div style="border-top:1px solid var(--line-2);padding-top:16px;margin-bottom:14px">
   <h3 style="margin:0 0 4px;font-size:15px">关于我（Markdown，前台 #/about 展示）</h3>
   <textarea id="about-md" rows="6" style="width:100%;font:13px/1.6 ui-monospace,Consolas,monospace" placeholder="写点自我介绍…">${esc(aboutMd)}</textarea>
   <button class="btn p" id="about-save" style="height:32px;margin-top:8px">保存关于我</button>
  </div>
  <div style="border-top:1px solid var(--line-2);padding-top:16px;margin-bottom:14px">
   <h3 style="margin:0 0 4px;font-size:15px">友情链接（前台 #/about 展示）</h3>
   <p style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><input id="lk-n" placeholder="名称" style="width:130px"><input id="lk-u" placeholder="https://…" style="width:200px"><input id="lk-i" placeholder="简介" style="width:150px"><input id="lk-s" placeholder="排序" value="0" style="width:70px"><button class="btn p" onclick="linkAdd()">添加</button></p>
   <table class="tb">${links.map(x=>`<tr><td>${esc(x.name)}<td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a><td>${esc(x.intro||'')}<td class="num">${x.sort}<td style="white-space:nowrap"><button class="btn" data-link-edit="${x.id}" data-name="${esc(x.name)}" data-url="${esc(x.url)}" data-intro="${esc(x.intro||'')}" data-sort="${x.sort}">编辑</button> <button class="btn d" data-link-del="${x.id}">删除</button>`).join('')||'<tr><td class="muted">暂无友链'}</table>
   <div id="lk-edit"></div>
  </div>
  <div style="border-top:1px solid var(--line-2);padding-top:16px;margin-bottom:14px">
   <h3 style="margin:0 0 4px;font-size:15px">赞赏二维码</h3>
   <p class="muted" style="margin:0 0 12px">上传后前台右栏与文章页底部会出现「请站长喝杯奶茶」入口，点击弹出大图。站点完全免费，自愿赞助。</p>
  </div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
   ${['wxpay','alipay'].map(k=>`
    <div style="border:1px solid var(--line);border-radius:12px;padding:14px;text-align:center">
     <b style="font-size:13px;color:var(--t)">${k=='wxpay'?'微信收款码':'支付宝收款码'}</b>
     <div id="qr-${k}" style="width:120px;height:120px;margin:10px auto;border-radius:10px;border:1px solid var(--line);display:grid;place-items:center;overflow:hidden;background:var(--surface-2);color:var(--m);font-size:12px">${SITE[k]?`<img src="${SITE[k]}" style="width:100%;height:100%;object-fit:contain">`:'未上传'}</div>
     <div style="display:flex;gap:8px;justify-content:center">
      <label class="btn p" style="cursor:pointer;font-size:12px;padding:0 12px;height:30px;display:inline-grid;place-items:center">上传<input hidden type="file" accept=".png,.jpg,.jpeg,.webp" data-key="${k}" class="qr-file"></label>
      ${SITE[k]?'<button class="btn qr-del" data-key="'+k+'" style="font-size:12px;padding:0 12px;height:30px">删除</button>':''}
     </div>
    </div>`).join('')}
  </div>
  <p class="muted" id="qs" style="margin:12px 0 0"></p>
 </div>`);
 const lf=document.getElementById('lf');
 if(lf)lf.onchange=async e=>{const f=e.target.files[0];if(!f)return;
  const s=document.getElementById('ls');s.textContent='上传中…';
  try{const x=new XMLHttpRequest();x.open('POST','/api/admin/img/logo?name='+encodeURIComponent(f.name));
   const r=await new Promise((ok,no)=>{x.upload.onprogress=e=>s.textContent=`上传 ${Math.round(e.loaded/e.total*100)}%`;x.onload=()=>{try{const d=JSON.parse(x.responseText||'{}');x.status==200?ok(d):no(new Error(d.err||'上传失败'))}catch(_){no(new Error('上传失败'))}};x.onerror=()=>no(new Error('网络错误'));x.send(f)});
   SITE.logo=r.url;paintAdminLogo();toast('Logo 已更新');settings()}
  catch(err){s.textContent='';toast(err)}};
 const lr=document.getElementById('lr');
 if(lr)lr.onclick=async()=>{try{await api('admin/img/logo','DELETE');SITE.logo=null;paintAdminLogo();toast('已恢复默认 Logo');settings()}catch(e){toast(e)}}
 document.getElementById('cf-save').onclick=async()=>{try{
   await api('admin/site','POST',{site_name:v('cf-name'),site_desc:v('cf-desc'),site_foot:v('cf-foot')});
   SITE.name=v('cf-name')||SITE.name;SITE.desc=v('cf-desc');SITE.foot=v('cf-foot');
   toast('站点信息已保存');document.getElementById('cf-msg').textContent='已保存 ✓';paintAdminLogo()}catch(e){toast(e)}};
 document.getElementById('about-save').onclick=async()=>{try{await api('admin/about','POST',{md:document.getElementById('about-md').value});toast('关于我已保存')}catch(e){toast(e)}};
 document.querySelectorAll('.qr-file').forEach(inp=>inp.onchange=async e=>{const k=e.target.dataset.key,f=e.target.files[0];if(!f)return;
  const s=document.getElementById('qs');
  try{const x=new XMLHttpRequest();x.open('POST','/api/admin/img/'+k+'?name='+encodeURIComponent(f.name));
   const r=await new Promise((ok,no)=>{x.onload=()=>{try{const d=JSON.parse(x.responseText||'{}');x.status==200?ok(d):no(new Error(d.err||'上传失败'))}catch(_){no(new Error('上传失败'))}};x.onerror=()=>no(new Error('网络错误'));x.send(f)});
   SITE[k]=r.url;toast((k=='wxpay'?'微信':'支付宝')+'收款码已更新');settings()}
  catch(err){if(s)s.textContent='';toast(err)}});
 document.querySelectorAll('.qr-del').forEach(b=>b.onclick=async e=>{const k=e.target.dataset.key;
  try{await api('admin/img/'+k,'DELETE');SITE[k]=null;toast('已删除');settings()}catch(err){toast(err)}})};
// 友链增删改排序
const linkAdd=async()=>{const name=v('lk-n'),url=v('lk-u');if(!name||!url)return toast('请填写名称与链接');try{await api('admin/links','POST',{name,url,intro:v('lk-i'),sort:+v('lk-s')||0});toast('已添加');settings()}catch(e){toast(e)}};
const linkDel=async id=>{if(confirm('删除该友链？'))try{await api('admin/links/'+id,'DELETE');settings()}catch(e){toast(e)}};
// P2-1：友链编辑/删除改 data-* + 事件委托（弃内联 onclick 字符串拼接，堵 \ 逃逸注入）
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-link-edit]');
  if(t){const d=t.dataset;linkEdit(+d.linkEdit,d.name||'',d.url||'',d.intro||'',+d.sort||0);return}
  const t2=e.target.closest('[data-link-del]');
  if(t2)linkDel(+t2.dataset.linkDel);
});
const linkEdit=(id,name,url,intro,sort)=>{
  document.getElementById('lk-edit').innerHTML=`<div class="card" style="padding:12px;margin-top:10px"><b>编辑友链 #${id}</b><p style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><input id="le-n" value="${esc(name)}" style="width:130px"><input id="le-u" value="${esc(url)}" style="width:200px"><input id="le-i" value="${esc(intro)}" style="width:150px"><input id="le-s" value="${sort}" style="width:70px"><button class="btn p" id="le-save">保存</button> <button class="btn" id="le-cancel">取消</button></p></div>`;
  document.getElementById('le-cancel').onclick=()=>document.getElementById('lk-edit').innerHTML='';
  document.getElementById('le-save').onclick=async()=>{try{await api('admin/links','POST',{id,name:v('le-n'),url:v('le-u'),intro:v('le-i'),sort:+v('le-s')||0});toast('已更新');settings()}catch(e){toast(e)}};
};
// ═══ 成员管理（含治理 UI：禁言档位/封禁 + 状态列 + 搜索筛选） ═══
let _usF={q:'',role:''};
async function users(){const u=await api('admin/users');
 const muteTxt=x=>{
  if(x.banned)return '<span class="chip-st" style="color:var(--ad-red)">已封禁'+(x.ban_reason?'：'+esc(x.ban_reason):'')+'</span>';
  if(x.mute_until===-1)return '<span class="chip-st pending">永久禁言</span>';
  if(x.mute_until&&x.mute_until>Math.floor(Date.now()/1000))return '<span class="chip-st pending">禁言至 '+D(x.mute_until)+'</span>';
  return '<span class="chip-st ok">正常</span>';
 };
 const userRow=x=>{
  const roleCell=x.role=='admin'?'站长':'<select onchange="ur('+x.id+',this.value)" style="width:110px"><option value="mod" '+(x.role=='mod'?'selected':'')+'>审核员<option value="user" '+(x.role=='user'?'selected':'')+'>普通用户</select>';
  let ops='';
  if(x.role!='admin'){
   ops='<button class="btn" onclick="muteUi('+x.id+',\''+esc(x.name).replace(/'/g,'')+'\')">禁言</button> '
    +(x.banned?'<button class="btn" onclick="unbanU('+x.id+')">解封</button>':'<button class="btn d" onclick="banU('+x.id+',\''+esc(x.name).replace(/'/g,'')+'\')">封禁</button>')
    +' <button class="btn d" onclick="ud('+x.id+')">删除</button>';
  }
  return '<tr><td>'+esc(x.name)+' <span class="muted">'+esc(x.email||'')+(x.verified?'':' 未验证')+'</span>'
   +'<td>'+roleCell+'<td>'+muteTxt(x)+'<td>'+D(x.ts)+'<td style="white-space:nowrap">'+ops;
 };
 R('<div class="card" style="padding:16px;margin-bottom:16px"><b>添加成员</b><p style="display:flex;gap:10px;flex-wrap:wrap"><input id="nn" placeholder="用户名" style="width:180px"><input id="ne" placeholder="邮箱" style="width:200px"><input id="np" placeholder="初始密码（至少 8 位）" style="width:200px"><select id="nr" style="width:150px"><option value="mod">审核员<option value="user">普通用户</select><button class="btn p" id="na">添加</button></p><p class="muted">审核员：可审核评论/留言、发布和编辑文章，不能管理成员。</p></div>'
  +'<div class="card" style="overflow:auto"><div class="us-bar"><input id="us-q" placeholder="搜索用户名 / 邮箱"><select id="us-role"><option value="">全部权限</option><option value="admin">站长</option><option value="mod">审核员</option><option value="user">普通用户</option></select><span class="muted" id="us-cnt"></span></div><table class="tb"><tr><th>用户<th>角色<th>状态<th>注册<th style="width:260px">操作</tr><tbody id="us-tb"></tbody></table></div>');
 const paintUs=()=>{
  const q=(_usF.q||'').toLowerCase();
  const fs=u.filter(x=>{
   if(_usF.role&&x.role!=_usF.role)return false;
   if(q&&!(x.name||'').toLowerCase().includes(q)&&!(x.email||'').toLowerCase().includes(q))return false;
   return true;
  });
  $('#us-tb').innerHTML=fs.map(userRow).join('')||'<tr><td colspan="5" class="muted" style="padding:18px;text-align:center">没有匹配的成员</td></tr>';
  $('#us-cnt').textContent='匹配 '+fs.length+' / '+u.length+' 人';
 };
 paintUs();
 $('#us-q').value=_usF.q||'';$('#us-role').value=_usF.role||'';
 $('#us-q').oninput=e=>{_usF.q=e.target.value.trim();paintUs()};
 $('#us-role').onchange=e=>{_usF.role=e.target.value;paintUs()};
 $('#na').onclick=async()=>{try{await api('admin/users','POST',{name:$('#nn').value,email:$('#ne').value,pw:$('#np').value,role:$('#nr').value});toast('已添加');users()}catch(e){toast(e)}}}
// 禁言档位弹层：1/7/30 天/永久 + 原因
const muteUi=(id,name)=>{
  const m=document.createElement('div');m.className='mask';m.onclick=e=>{if(e.target==m)m.remove()};
  m.innerHTML=`<div class="auth"><button class="x" aria-label="关闭" onclick="this.closest('.mask').remove()">✕</button><h2>禁言 ${esc(name)}</h2>
   <p class="sub">选择禁言时长（1 / 7 / 30 天 / 永久），可附原因（站内信通知用户）</p>
   <div class="field"><input id="mu-r" placeholder="原因（可空）"></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin:12px 0">
    <button class="btn" data-d="1">1 天</button><button class="btn" data-d="7">7 天</button><button class="btn" data-d="30">30 天</button><button class="btn d" data-d="-1">永久</button>
   </div></div>`;
  document.body.append(m);
  m.querySelectorAll('[data-d]').forEach(b=>b.onclick=async()=>{
   try{await api('admin/users/'+id+'/mute','POST',{days:+b.dataset.d,reason:document.getElementById('mu-r').value});toast('已禁言');m.remove();users()}catch(e){toast(e)}});
};
const banU=(id,name)=>{if(confirm('封禁 '+name+'？封禁后无法登录并被踢下线。')){const reason=prompt('封禁原因（可空）')||'';api('admin/users/'+id+'/ban','POST',{reason}).then(()=>{toast('已封禁');users()}).catch(toast)}};
const unbanU=async id=>{try{await api('admin/users/'+id+'/unban','POST');toast('已解封');users()}catch(e){toast(e)}};
const ur=(id,role)=>api('admin/users/'+id,'POST',{role}).then(()=>toast('已更新')).catch(toast);
const ud=async id=>{if(confirm('确定删除该用户及其评论、收藏？'))try{await api('admin/users/'+id,'DELETE');users()}catch(e){toast(e)}};
// 启动（含后端不可达兜底）
init = (function(orig){
  return function(){
    return orig.apply(this,arguments).catch(e=>{
      const r=document.getElementById('root');
      if(!r||!r.innerHTML.trim()){
        r.innerHTML=`<div class="mask" style="background:rgba(4,6,11,.55)"><div class="auth">
          <div class="badge">!</div>
          <h2>无法连接后端</h2>
          <p class="sub">${esc(e&&e.message||'接口请求失败')}</p>
          <p class="foot muted">请确认服务已启动、数据库可用<br>（静态预览模式下没有 /api 接口）</p>
          <p class="foot"><a href="/">返回前台</a></p>
        </div></div>`;
      }
    });
  };
})(init);
init();
// 3D 玻璃球背景（与前台一致）
(function(){
  const c=document.getElementById('canvas-bg'); if(!c) return;
  const ctx=c.getContext('2d');
  let w,h,balls=[],mx=-9999,my=-9999;
  const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
  function resize(){w=c.width=innerWidth;h=c.height=innerHeight}
  resize(); addEventListener('resize',resize);
  addEventListener('mousemove',e=>{mx=e.clientX;my=e.clientY},{passive:true});
  addEventListener('mouseleave',()=>{mx=my=-9999});
  class Ball{
    constructor(){
      this.x=Math.random()*w; this.y=Math.random()*h;
      this.r=34+Math.random()*70;
      this.bx=(Math.random()-.5)*.26; this.by=(Math.random()-.5)*.26;
      this.vx=0; this.vy=0;
      this.a=.045+Math.random()*.06;
      this.ph=Math.random()*Math.PI*2;
      this.depth=.45+Math.random()*.7;
    }
    update(){
      this.x+=this.bx+this.vx; this.y+=this.by+this.vy;
      this.vx*=.94; this.vy*=.94;
      if(this.x<-this.r){this.x=-this.r;this.bx=Math.abs(this.bx)}
      if(this.x>w+this.r){this.x=w+this.r;this.bx=-Math.abs(this.bx)}
      if(this.y<-this.r){this.y=-this.r;this.by=Math.abs(this.by)}
      if(this.y>h+this.r){this.y=h+this.r;this.by=-Math.abs(this.by)}
      const dx=this.x-mx,dy=this.y-my,d=Math.hypot(dx,dy),R=this.r+140;
      if(d<R&&d>.1){const p=(1-d/R)*.85;this.vx+=dx/d*p;this.vy+=dy/d*p}
      this.ph+=.008;
    }
    draw(){
      const r=this.r*(1+Math.sin(this.ph)*.06);
      const g=ctx.createRadialGradient(this.x-r*.3,this.y-r*.32,r*.05,this.x,this.y,r);
      g.addColorStop(0,`rgba(226,232,240,${this.a*this.depth*1.5})`);
      g.addColorStop(.45,`rgba(148,163,184,${this.a*this.depth})`);
      g.addColorStop(1,'rgba(100,116,139,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(this.x,this.y,r,0,Math.PI*2); ctx.fill();
    }
  }
  const N=innerWidth<760?4:7;
  for(let i=0;i<N;i++){const b=new Ball();b.update();balls.push(b)}
  function anim(){
    ctx.clearRect(0,0,w,h);
    for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++){
      const dx=balls[i].x-balls[j].x,dy=balls[i].y-balls[j].y,d=Math.hypot(dx,dy);
      if(d<280){
        const o=(1-d/280)*.05;
        ctx.strokeStyle=`rgba(148,163,184,${o})`; ctx.lineWidth=.8;
        ctx.beginPath(); ctx.moveTo(balls[i].x,balls[i].y);
        ctx.lineTo(balls[j].x,balls[j].y); ctx.stroke();
      }
    }
    balls.forEach(b=>{b.update();b.draw()});
    if(!reduce) requestAnimationFrame(anim);
  }
  anim();
})();
