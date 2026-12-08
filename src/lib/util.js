// 共享工具（T4）：字符串/密码/时间/响应外形等横切助手
const crypto=require('crypto'),{promisify}=require('util');
const bad=(res,err,c=400)=>res.status(c).json({err});
const str=x=>String(x??'').trim(),pwd=x=>String(x??'');
const now=()=>Math.floor(Date.now()/1000),sha=s=>crypto.createHash('sha256').update(s).digest('hex'),rnd=()=>crypto.randomBytes(32).toString('hex');
const likeEsc=s=>String(s??'').replace(/[\\%_]/g,c=>'\\'+c); // LIKE 通配转义（% _ \）
const NAME=/^[\p{L}\p{N}_]{2,20}$/u,EMAIL=/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
// 密码：scrypt 加盐
const scrypt=promisify(crypto.scrypt);
const hash=async(w,s=crypto.randomBytes(16).toString('hex'))=>s+'$'+(await scrypt(w,s,64)).toString('hex');
const check=async(w,h)=>{const[s,x]=h.split('$');return crypto.timingSafeEqual(await scrypt(w,s,64),Buffer.from(x,'hex'))};
const isStaff=u=>!!u&&['admin','mod'].includes(u.role);
// links 列存 JSON 文本，此处解析一次（列是 VARCHAR 非 JSON 类型，须自行 parse 并兜底）
const parseLinks=s=>{try{const v=JSON.parse(s||'[]');return Array.isArray(v)?v:[]}catch(e){return[]}};
// 通用 JSON 数组列（featured/gallery）：解析兜底空数组
const parseJ=s=>parseLinks(s);
const U=x=>({id:x.id,name:x.name,role:x.role,nickname:x.nickname||'',avatar:x.avatar||'',sign:x.sign||'',bio:x.bio||'',banner:x.banner||'',links:parseLinks(x.links),skills:x.skills||'',
  featured:parseJ(x.featured),notice:x.notice||'',theme:x.theme||'',
  show_activity:x.show_activity==null?1:+x.show_activity,allow_msg:x.allow_msg==null?1:+x.allow_msg,
  share_title:x.share_title||'',share_desc:x.share_desc||'',gallery:parseJ(x.gallery)});
module.exports={bad,str,pwd,now,sha,rnd,likeEsc,NAME,EMAIL,hash,check,isStaff,parseLinks,parseJ,U};
