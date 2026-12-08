// home_msgs 表 SQL 收口（⑧ 主页留言板：无审核，页主/留言人可删）
const{q,q1}=require('../pool');
const SELECT='SELECT h.id,h.uid,h.body,h.ts,u.name,u.nickname,u.avatar FROM home_msgs h JOIN users u ON u.id=h.uid';
const listByTo=(to_uid,limit)=>q(`${SELECT} WHERE h.to_uid=? ORDER BY h.id DESC LIMIT ?`,[to_uid,limit]);
const countByTo=async to_uid=>(await q1('SELECT COUNT(*) n FROM home_msgs WHERE to_uid=?',[to_uid])).n;
const create=({to_uid,uid,body,ts})=>q('INSERT INTO home_msgs(to_uid,uid,body,ts) VALUES(?,?,?,?)',[to_uid,uid,body,ts]);
const getById=id=>q1('SELECT id,to_uid,uid FROM home_msgs WHERE id=?',[id]);
const remove=id=>q('DELETE FROM home_msgs WHERE id=?',[id]);
module.exports={listByTo,countByTo,create,getById,remove};
