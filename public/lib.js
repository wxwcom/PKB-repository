// 前端公共库：esc/api/toast/inl/md + 增强渲染管线（T8：KaTeX/hljs/mermaid）
const $=s=>document.querySelector(s),
      esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&'+'amp;','<':'&'+'lt;','>':'&'+'gt;','"':'&'+'quot;'}[c])),
      D=t=>new Date(t*1000).toLocaleDateString();
const api=async(p,m='GET',b)=>{const r=await fetch('/api/'+p,{method:m,headers:{'Content-Type':'application/json'},body:b&&JSON.stringify(b)});let d;try{d=await r.json()}catch(e){d={err:'服务响应异常'}}if(!r.ok)throw Object.assign(new Error(d.err||'出错了'),d);return d};
const toast=t=>{const e=document.createElement('div');e.className='toast';e.textContent=t.message||t;document.body.append(e);setTimeout(()=>e.remove(),2400)};
// safe()：URL 协议黑名单（P2-2 加固：先剔除 \t\n\r 再匹配，堵 java\tscript: 类内嵌空白绕过；
// 返回清洗后 URL，避免把控制字符带进 href/src）
const safe=u=>{const s=String(u==null?'':u).replace(/[\t\n\r]/g,'');return /^\s*(javascript|data|vbscript):/i.test(s)?'#':s};
// 行内渲染：先抽行内代码占位 → @提及 chip（白名单字符集，esc 已先行）→ 媒体/链接/bold
const inl=s=>{
  const ic=[];
  let t=s.replace(/`([^`]+)`/g,(_,c)=>'\x00'+(ic.push('<code>'+c+'</code>')-1)+'\x00');
  t=t.replace(/(^|[\s>])@([\p{L}\p{N}_]{2,20})/gu,(_,p,n)=>p+`<a class="mchip" href="#/u/${n}">@${n}</a>`);
  t=t.replace(/\x00(\d+)\x00/g,(_,i)=>ic[i]);
  return t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g,(_,a,u)=>/\.(mp4|webm)$/i.test(u)?`<video controls preload="metadata" src="${safe(u)}"></video>`:`<img loading="lazy" alt="${a}" src="${safe(u)}">`).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,(_,t,u)=>`<a ${t.startsWith('📎')?'class="dl" ':''}href="${safe(u)}" target="_blank" rel="noopener">${t}</a>`).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>');
};
// ---- KaTeX（缺库优雅降级为原样文本） ----
const texHtml=(t,display)=>{
  if(typeof katex==='undefined')return display?'$$'+t+'$$':'<code>$'+t+'$</code>';
  try{return katex.renderToString(t,{displayMode:display,throwOnError:false,strict:false})}catch(e){return display?'$$'+t+'$$':'<code>$'+t+'$</code>'}
};
// 迷你 Markdown 增强管线（T8，顺序强制）：
// esc → 围栏代码块抽取占位（```mermaid 分流）→ KaTeX（$$…$$/$…$）→ 块级（标题 id=sec-N）→ inl()（含 mchip）→ 代码块还原
function md(s){const cb=[],mb=[],kb=[],ib=[],LI=/^\s*([-*]|\d+\.)\s+/;
 let t=esc(String(s==null?'':s).replace(/\r/g,''));
 // ① 围栏代码：mermaid 分流，其余进 <pre><code>
 t=t.replace(/```(\w*)\n([\s\S]*?)```/g,(_,lang,code)=>{
  if((lang||'').toLowerCase()==='mermaid')return '\n@@M'+(mb.push(code)-1)+'@@\n';
  return '\n@@'+(cb.push('<pre><code class="lang-'+(lang||'')+'">'+code+'</code></pre>')-1)+'@@\n';
 });
 // ② KaTeX 块级 $$…$$（贪婪安全：非贪婪跨行）
 t=t.replace(/\$\$([\s\S]+?)\$\$/g,(_,m)=>'\n@@K'+(kb.push(m)-1)+'@@\n');
 // ③ KaTeX 行内 $…$（开闭符内侧无空格）
 t=t.replace(/\$([^\s$][^$\n]*?[^\s$])\$/g,(_,m)=>'@@I'+(ib.push(m)-1)+'@@');
 // ④ 块级解析（标题 id=sec-N 供 TOC）
 const L=t.split('\n'),o=[];let i=0,m,secN=0;
 while(i<L.length){const l=L[i];
  if(m=l.match(/^@@([KMI]?)(\d+)@@$/)){
   const k=m[1],n=+m[2];
   o.push(k==='K'?texHtml(kb[n],true):k==='I'?texHtml(ib[n],false):k==='M'?'<div class="mermaid">'+mb[n]+'</div>':cb[n]);
   i++}
  else if(m=l.match(/^(#{1,6})\s+(.*)/)){o.push(`<h${m[1].length} id="sec-${++secN}">${inl(m[2])}</h${m[1].length}>`);i++}
  else if(LI.test(l)){const t2=/^\s*\d/.test(l)?'ol':'ul',a=[];while(i<L.length&&LI.test(L[i]))a.push('<li>'+inl(L[i++].replace(LI,''))+'</li>');o.push(`<${t2}>${a.join('')}</${t2}>`)}
  else if(l.startsWith('&gt;')){const a=[];while(i<L.length&&L[i].startsWith('&gt;'))a.push(L[i++].replace(/^&gt;\s?/,''));o.push('<blockquote>'+inl(a.join('<br>'))+'</blockquote>')}
  else if(l[0]=='|'&&/^\|[\s:|-]+$/.test(L[i+1]||'')){const r=x=>x.replace(/^\||\|$/g,'').split('|'),h=r(l),b=[];i+=2;while(i<L.length&&L[i][0]=='|')b.push(r(L[i++]));o.push('<table><tr>'+h.map(c=>`<th>${inl(c)}</th>`).join('')+'</tr>'+b.map(x=>'<tr>'+x.map(c=>`<td>${inl(c)}</td>`).join('')+'</tr>').join('')+'</table>')}
  else if(/^---+$/.test(l)){o.push('<hr>');i++}
  else if(l.trim()){const a=[l];i++;while(i<L.length&&L[i].trim()&&!/^(#|@@|&gt;|\||---)/.test(L[i])&&!LI.test(L[i])){if(/^@@[KMI]?\d+@@$/.test(L[i]))break;a.push(L[i++])}o.push('<p>'+inl(a.join('<br>'))+'</p>')}
  else i++}
 // ⑤ 行内占位还原（KaTeX 行内可能出现在段落/列表文本里）
 return o.join('').replace(/@@I(\d+)@@/g,(_,n)=>texHtml(ib[+n],false));
}
// ---- DOM 后处理：hljs 高亮 + mermaid 渲染（md() 只产 HTML，增强在插入 DOM 后） ----
function loadScript(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.append(s)})}
async function enhanceMd(root){
  if(!root)return;
  if(typeof hljs!=='undefined'){root.querySelectorAll('pre code').forEach(c=>{try{hljs.highlightElement(c)}catch(e){}})}
  const ms=root.querySelectorAll('.mermaid');
  if(ms.length){
    try{
      if(typeof mermaid==='undefined')await loadScript('/vendor/mermaid/mermaid.min.js');
      if(typeof mermaid!=='undefined'){
        mermaid.initialize({startOnLoad:false,theme:document.documentElement.dataset.theme=='dark'?'dark':'default',securityLevel:'strict'});
        await mermaid.run({nodes:ms});
      }
    }catch(e){ms.forEach(el=>{ // 优雅降级：还原为普通代码块
      const pre=document.createElement('pre');const code=document.createElement('code');code.textContent=el.textContent;pre.append(code);el.replaceWith(pre)})}
  }
}
