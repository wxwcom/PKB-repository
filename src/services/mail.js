// 邮件服务（T4/T6）：SMTP 可在后台配置，未配置时打印控制台
// 模板主题统一后缀 `· {site_name}`（arch §7-9）；fanoutEmail 仅在 user_prefs.email_notify=1 时发
const nodemailer=require('nodemailer');
const config=require('../config');
const settings=require('../db/repos/settings');
const tokens=require('../db/repos/tokens');
const userPrefs=require('../db/repos/user_prefs');
const users=require('../db/repos/users');
let smtpCfg=null,mailTr=null;
const loadMailCfg=async()=>{ // 从 settings 读 SMTP 配置（后台可改），没有再回落 .env
  if(!smtpCfg){
    const host=await settings.get('smtp_host'),port=await settings.get('smtp_port'),
      user=await settings.get('smtp_user'),pass=await settings.get('smtp_pass'),
      from=await settings.get('smtp_from');
    smtpCfg={host:host||config.SMTP.host,port:+(port||config.SMTP.port||465),user:user||config.SMTP.user,pass:pass||config.SMTP.pass,from:from||config.SMTP.from||config.SMTP.user};
    mailTr=smtpCfg.host?nodemailer.createTransport({host:smtpCfg.host,port:smtpCfg.port,secure:smtpCfg.port==465,auth:{user:smtpCfg.user,pass:smtpCfg.pass}}):null;
  }
  return smtpCfg;
};
const mail=async(to,subject,html)=>{
  const c=await loadMailCfg();
  if(mailTr)return mailTr.sendMail({from:c.from,to,subject,html}).catch(e=>console.error('邮件发送失败:',e.message));
  console.log(`\n[开发模式：未配置 SMTP，邮件仅打印]\n收件人: ${to}\n主题: ${subject}\n${html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')}\n`);
};
const resetSmtp=()=>{smtpCfg=null}; // 后台改配置后重置缓存
// HTML 转义（P1-1）：评论正文/标题/用户名进邮件模板前必须转义，防邮件 HTML 注入/钓鱼
const escHtml=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const siteName=async()=>{const n=await settings.get('site_name');return n&&String(n).trim()?String(n).trim():'技术分享站'};
const sendVerify=async(uid,n,m,t)=>{const u=`${config.BASE_URL}/api/verify?t=${t||await tokens.mk(uid,'verify',86400)}`;mail(m,'请验证你的邮箱 · 技术分享站',`<p>${escHtml(n)}，你好：</p><p>请在 24 小时内点击下面的链接完成邮箱验证：</p><p><a href="${u}">${u}</a></p><p>如果不是你本人操作，请忽略这封邮件。</p>`)}; // t=外部已建好的令牌：不带则自建（resend 用）；register 同步建令牌后传入，避免异步重建吞掉并行写入的令牌（竞态根治）
// ---- T6 模板：主题后缀 `· {site_name}` ----
const linkOf=(pid,anchor)=>`${config.BASE_URL}/#/p/${pid}${anchor?'?c='+String(anchor).replace(/^c/,''):''}`;
const tplComment=async({title,by,body,link})=>{
  const s=await siteName();
  return{subject:`《${title}》有新评论 · ${s}`,html:`<p>${escHtml(by)} 在《${escHtml(title)}》发表了评论：</p><blockquote>${escHtml(body)}</blockquote><p><a href="${escHtml(link)}">查看原文</a></p>`}};
const tplReply=async({title,by,body,link})=>{
  const s=await siteName();
  return{subject:`你的评论有新回复 · ${s}`,html:`<p>${escHtml(by)} 回复了你在《${escHtml(title)}》的评论：</p><blockquote>${escHtml(body)}</blockquote><p><a href="${escHtml(link)}">查看回复</a></p>`}};
const tplMention=async({title,by,body,link})=>{
  const s=await siteName();
  return{subject:`${by} 在《${title}》中提到了你 · ${s}`,html:`<p>${escHtml(by)} 在《${escHtml(title)}》的评论中提到了你：</p><blockquote>${escHtml(body)}</blockquote><p><a href="${escHtml(link)}">查看评论</a></p>`}};
// 站内信必达，邮件按偏好 fire-and-forget（arch §1.7 / §7-8）
const fanoutEmail=async(uid,tpl,ctx)=>{
  try{
    const p=await userPrefs.get(uid);
    if(!p||!p.email_notify)return;
    const u=await users.findById(uid);
    if(!u||!u.email)return;
    const{subject,html}=await tpl(ctx);
    mail(u.email,subject,html).catch(()=>{});
  }catch(e){/* 邮件失败不影响主流程 */}
};
module.exports={loadMailCfg,mail,resetSmtp,sendVerify,tplComment,tplReply,tplMention,fanoutEmail,siteName,linkOf,escHtml};
