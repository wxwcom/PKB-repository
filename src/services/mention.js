// @提及服务（T6）：解析 → 批量查用户 → ≤5 扇出、排除自己、同人去重
// 正则与 NAME 一致：@([\p{L}\p{N}_]{2,20})（arch §1.3 / §7-11）
const users=require('../db/repos/users');
const MENTION_RE=/@([\p{L}\p{N}_]{2,20})/gu;
const extract=t=>{
  const s=String(t||''),out=[];
  s.replace(MENTION_RE,(_,n)=>{out.push(n);return _});
  return out;
};
// 返回 {targets:[{id,name,...}],ignored:n}；limit 默认 5
const resolve=async(text,{excludeUid,limit=5}={})=>{
  const names=[...new Set(extract(text))];
  const targets=[];
  let ignored=0;
  if(names.length){
    const rows=await users.findManyByNames(names.slice(0,50));
    const seen=new Set();
    for(const r of rows){
      if(excludeUid&&r.id===excludeUid)continue;
      if(seen.has(r.id))continue;
      if(targets.length>=limit){ignored++;continue}
      seen.add(r.id);targets.push(r);
    }
    // 命中名字但因上限被截断的也计 ignored
    const matched=new Set(rows.filter(r=>!excludeUid||r.id!==excludeUid).map(r=>r.id));
    if(matched.size>targets.length)ignored=Math.max(ignored,matched.size-targets.length);
  }
  return{targets,ignored};
};
module.exports={extract,resolve,MENTION_RE};
