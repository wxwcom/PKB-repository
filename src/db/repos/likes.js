// likes 表 SQL 收口（T12：评论点赞/感谢，切换式）
const{q,q1}=require('../pool');
// 切换：已存在则删（返回 0），否则插入（返回 1）；计数由 recompute 统一写回 comments
const toggle=async({uid,cid,kind,ts})=>{
  const d=await q('DELETE FROM likes WHERE uid=? AND cid=? AND kind=?',[uid,cid,kind]);
  if(d.affectedRows)return 0;
  const ins=await q('INSERT INTO likes(uid,cid,kind,ts) VALUES(?,?,?,?)',[uid,cid,kind,ts]);
  return ins.affectedRows?1:0;
};
const exists=(uid,cid,kind)=>q1('SELECT 1 FROM likes WHERE uid=? AND cid=? AND kind=?',[uid,cid,kind]);
const countOf=(cid,kind)=>q1('SELECT COUNT(*) n FROM likes WHERE cid=? AND kind=?',[cid,kind]);
// 写回 comments 计数列（点赞/感谢各一次 upsert 语义：以 likes 表为准）
const recompute=async(cid)=>{
  const l=await countOf(cid,'like'),t=await countOf(cid,'thanks');
  await q('UPDATE comments SET likes=?,thanks=? WHERE id=?',[l.n,t.n,cid]);
  return{likes:l.n,thanks:t.n};
};
// 评论列表批量带出我的 like/thanks 状态
const myKinds=(uid,cids)=>{
  if(!uid||!cids.length)return q('SELECT cid,kind FROM likes WHERE 0');
  return q(`SELECT cid,kind FROM likes WHERE uid=? AND cid IN (${cids.map(()=>'?').join(',')})`,[uid,...cids]);
};
module.exports={toggle,exists,countOf,recompute,myKinds};
