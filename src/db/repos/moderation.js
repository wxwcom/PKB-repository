// 治理列 SQL 收口（T4）：users.mute_until / banned / ban_reason
const{q}=require('../pool');
const mute=(until,id)=>q('UPDATE users SET mute_until=? WHERE id=? AND role<>"admin"',[until,id]);
const unmute=id=>q('UPDATE users SET mute_until=0 WHERE id=?',[id]);
const ban=(reason,id)=>q('UPDATE users SET banned=1,ban_reason=? WHERE id=? AND role<>"admin"',[reason,id]);
const unban=id=>q("UPDATE users SET banned=0,ban_reason='' WHERE id=?",[id]);
module.exports={mute,unmute,ban,unban};
