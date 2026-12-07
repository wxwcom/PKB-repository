// 治理拦截（arch §1.8 / §4.3，P1-15 策略层）：挂到写接口
// banned=1 → 403「账号已被封禁：{ban_reason}」（登录接口同口径另行拦截）
// mute_until=-1 或 >now() → 403「禁言中：{到期时间}」；0=未禁言
const now=()=>Math.floor(Date.now()/1000);
const fmt=ts=>{const d=new Date(ts*1000),p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`};
const guard=(req,res,next)=>{
  const u=req.u;
  if(!u)return next(); // 未登录交由 need() 处理
  if(u.banned)return res.status(403).json({err:'账号已被封禁：'+(u.ban_reason||'无')});
  const m=+u.mute_until||0;
  if(m===-1||m>now())return res.status(403).json({err:'禁言中：'+(m===-1?'永久':fmt(m))});
  next();
};
module.exports=guard;
