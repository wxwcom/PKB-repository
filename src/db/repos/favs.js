// favs 表 SQL 收口（T4/T5）
const{q,q1}=require('../pool');
const remove=(uid,pid)=>q('DELETE FROM favs WHERE uid=? AND pid=?',[uid,pid]);
// INSERT IGNORE：主键(uid,pid)冲突返回 affectedRows=0，调用方据此做 toggle（P3-8 竞态不再抛 ER_DUP_ENTRY）
const add=(uid,pid)=>q('INSERT IGNORE INTO favs(uid,pid) VALUES(?,?)',[uid,pid]);
const exists=async(uid,pid)=>!!await q1('SELECT 1 FROM favs WHERE uid=? AND pid=?',[uid,pid]);
const countByPost=async pid=>(await q1('SELECT COUNT(*) n FROM favs WHERE pid=?',[pid])).n;
// 个人主页：最近收藏
const listByUser=(uid,limit)=>q('SELECT f.pid,p.title,p.summary,p.ts FROM favs f JOIN posts p ON p.id=f.pid WHERE f.uid=? AND p.status=\'pub\' ORDER BY p.ts DESC LIMIT ?',[uid,limit]);
const countByUser=async uid=>(await q1('SELECT COUNT(*) n FROM favs WHERE uid=?',[uid])).n;
module.exports={remove,add,exists,countByPost,listByUser,countByUser};
