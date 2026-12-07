// sess 表 SQL 收口（T4）
const{q,q1}=require('../pool');
const create=(tok,uid,exp)=>q('INSERT INTO sess(tok,uid,exp) VALUES(?,?,?)',[tok,uid,exp]);
const removeByTok=tok=>q('DELETE FROM sess WHERE tok=?',[tok]);
const removeByUid=uid=>q('DELETE FROM sess WHERE uid=?',[uid]);
const listToks=uid=>q('SELECT tok FROM sess WHERE uid=?',[uid]);
const removeOthers=async(uid,keepTok)=>{const rows=await q('SELECT tok FROM sess WHERE uid=? AND tok<>?',[uid,keepTok||'']);for(const x of rows)await q('DELETE FROM sess WHERE tok=?',[x.tok]);return rows.length};
const findUserByTok=(tok,nowTs)=>q1('SELECT u.* FROM sess s JOIN users u ON u.id=s.uid WHERE s.tok=? AND s.exp>?',[tok,nowTs]);
const cleanup=nowTs=>q('DELETE FROM sess WHERE exp<?',[nowTs]);
module.exports={create,removeByTok,removeByUid,listToks,removeOthers,findUserByTok,cleanup};
