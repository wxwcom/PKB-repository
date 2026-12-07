// notifies 表 SQL 收口（T4）
const{q,q1}=require('../pool');
const insert=(uid,type,payload,ts)=>q('INSERT INTO notifies(uid,type,payload,ts) VALUES(?,?,?,?)',[uid,type,payload,ts]);
const listByUid=uid=>q('SELECT * FROM notifies WHERE uid=? ORDER BY id DESC LIMIT 30',[uid]);
const unreadCount=async uid=>(await q1('SELECT COUNT(*) n FROM notifies WHERE uid=? AND rd=0',[uid])).n;
const markRead=(uid,id)=>q('UPDATE notifies SET rd=1 WHERE uid=? AND id=?',[uid,id]);
const markAllRead=uid=>q('UPDATE notifies SET rd=1 WHERE uid=?',[uid]);
module.exports={insert,listByUid,unreadCount,markRead,markAllRead};
