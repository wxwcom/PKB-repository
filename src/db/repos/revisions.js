// post_revisions 表 SQL 收口（T5：全量快照修订）
const{q,q1}=require('../pool');
const nextRev=async pid=>(await q1('SELECT COALESCE(MAX(rev),0)+1 n FROM post_revisions WHERE pid=?',[pid])).n;
const create=({pid,rev,title,tags,summary,body,uid,ts})=>q('INSERT INTO post_revisions(pid,rev,title,tags,summary,body,uid,ts) VALUES(?,?,?,?,?,?,?,?)',[pid,rev,title,tags,summary,body,uid,ts]);
const listByPid=pid=>q('SELECT rev,title,uid,ts FROM post_revisions WHERE pid=? ORDER BY rev DESC',[pid]);
const getOne=(pid,rev)=>q1('SELECT * FROM post_revisions WHERE pid=? AND rev=?',[pid,rev]);
const trimOld=async(pid,keep)=>{
  const n=(await q1('SELECT COUNT(*) n FROM post_revisions WHERE pid=?',[pid])).n;
  if(n<=keep)return 0;
  const d=await q('DELETE FROM post_revisions WHERE pid=? ORDER BY rev ASC LIMIT ?',[pid,Math.max(0,n-keep)]);
  return d.affectedRows;
};
module.exports={nextRev,create,listByPid,getOne,trimOld};
