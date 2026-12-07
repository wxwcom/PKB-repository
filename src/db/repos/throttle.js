// throttle 表 SQL 收口（T4）：固定窗口限频
const{q,q1}=require('../pool');
const{now}=require('../../lib/util');
// 返回 0=放行，否则为建议等待分钟数
const wait=async(k,max,win)=>{const r=await q1('SELECT n,t FROM throttle WHERE k=? AND t>?',[k,now()-win]);return r&&r.n>=max?Math.ceil((r.t+win-now())/60):0};
const bump=async(k,win)=>{
  const t=now(),c=now()-win;
  await q('INSERT INTO throttle(k,n,t) VALUES(?,?,?) ON DUPLICATE KEY UPDATE n=IF(t>?,n+1,1),t=IF(t>?,t,VALUES(t))',[k,1,t,c,c]);
  return (await q1('SELECT n FROM throttle WHERE k=?',[k])).n;
};
const remove=k=>q('DELETE FROM throttle WHERE k=?',[k]);
const cleanup=since=>q('DELETE FROM throttle WHERE t<?',[since]);
module.exports={wait,bump,remove,cleanup};
