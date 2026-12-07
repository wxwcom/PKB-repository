// messages 表 SQL 收口（T12：留言板，先审后发）
const{q,q1}=require('../pool');
const SELECT_MSG='SELECT m.id,m.uid,m.body,m.status,m.ts,m.reply_body,m.reply_uid,m.reply_ts,u.name,u.nickname,u.avatar FROM messages m JOIN users u ON u.id=m.uid';
// 公开列表：pending 仅本人与 staff 可见（可见性在路由层组合条件）
const listVisible=({uid,staff,limit,offset})=>{
  const w=staff?"m.status<>'rejected' OR m.uid=?":"m.status='ok' OR m.uid=?";
  const a=staff?[uid||0,limit,offset]:[uid||0,limit,offset];
  return q(`${SELECT_MSG} WHERE (${w}) ORDER BY m.ts DESC LIMIT ? OFFSET ?`,a);
};
const countVisible=({uid,staff})=>{
  const w=staff?"m.status<>'rejected' OR m.uid=?":"m.status='ok' OR m.uid=?";
  return q1(`SELECT COUNT(*) n FROM messages m WHERE (${w})`,[uid||0]);
};
const listAdmin=status=>{
  if(status)return q(`${SELECT_MSG} WHERE m.status=? ORDER BY m.ts DESC LIMIT 200`,[status]);
  return q(`${SELECT_MSG} ORDER BY m.ts DESC LIMIT 200`);
};
const getById=id=>q1('SELECT m.*,u.name,u.nickname FROM messages m JOIN users u ON u.id=m.uid WHERE m.id=?',[id]);
const create=({uid,body,status,ts})=>q('INSERT INTO messages(uid,body,status,ts) VALUES(?,?,?,?)',[uid,body,status,ts]);
const setStatus=(status,id)=>q('UPDATE messages SET status=? WHERE id=?',[status,id]);
const setReply=({id,reply_body,reply_uid,reply_ts})=>q('UPDATE messages SET reply_body=?,reply_uid=?,reply_ts=? WHERE id=?',[reply_body,reply_uid,reply_ts,id]);
const remove=id=>q('DELETE FROM messages WHERE id=?',[id]);
const stats=()=>q1('SELECT COUNT(*) n,(SELECT COUNT(*) FROM messages WHERE status="pending") pending FROM messages');
module.exports={listVisible,countVisible,listAdmin,getById,create,setStatus,setReply,remove,stats};
