// comments 表 SQL 收口（T4/T5：两级回复 + 计数列）
const{q,q1}=require('../pool');
const listByPost=(pid,uid)=>q("SELECT c.id,c.parent_id,c.body,c.ts,c.status,c.likes,c.thanks,c.uid,u.name,u.nickname,u.avatar FROM comments c JOIN users u ON u.id=c.uid WHERE c.pid=? AND (c.status='ok' OR c.uid=?) ORDER BY c.ts",[pid,uid||0]);
const hasTrusted=async uid=>!!await q1("SELECT 1 FROM comments WHERE uid=? AND status='ok'",[uid]);
const create=({pid,uid,parent_id,body,status,ts})=>q('INSERT INTO comments(pid,uid,parent_id,body,status,ts) VALUES(?,?,?,?,?,?)',[pid,uid,parent_id||null,body,status,ts]);
const listAdmin=status=>q('SELECT c.id,c.body,c.ts,c.status,u.name,p.title FROM comments c JOIN users u ON u.id=c.uid JOIN posts p ON p.id=c.pid WHERE c.status=? ORDER BY c.ts DESC',[status]);
const setStatus=(status,id)=>q('UPDATE comments SET status=? WHERE id=?',[status,id]);
const getAuditInfo=id=>q1('SELECT c.uid,c.pid,c.body,p.title FROM comments c JOIN posts p ON p.id=c.pid WHERE c.id=?',[id]);
const getById=id=>q1('SELECT c.*,u.name,u.nickname FROM comments c JOIN users u ON u.id=c.uid WHERE c.id=?',[id]);
const remove=id=>q('DELETE FROM comments WHERE id=?',[id]);
const stats=()=>q1('SELECT COUNT(*) n,(SELECT COUNT(*) FROM comments WHERE status="pending") pending FROM comments');
// 个人主页：最近评论
const listByUser=(uid,limit)=>q('SELECT c.id,c.pid,c.body,c.ts,c.status,p.title FROM comments c JOIN posts p ON p.id=c.pid WHERE c.uid=? ORDER BY c.ts DESC LIMIT ?',[uid,limit]);
const countByUser=async uid=>(await q1('SELECT COUNT(*) n FROM comments WHERE uid=?',[uid])).n;
// 个人主页徽章：获赞数=已过审评论的 likes+thanks 之和（③ 成就徽章）
const likesReceived=async uid=>(await q1("SELECT COALESCE(SUM(likes+thanks),0) n FROM comments WHERE uid=? AND status='ok'",[uid])).n;
module.exports={listByPost,hasTrusted,create,listAdmin,setStatus,getAuditInfo,getById,remove,stats,listByUser,countByUser,likesReceived};
