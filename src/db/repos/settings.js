// settings 表 SQL 收口（T4）
const{q,q1}=require('../pool');
const get=async k=>(await q1('SELECT v FROM settings WHERE k=?',[k]))?.v||null;
const upsert=(k,v)=>q('INSERT INTO settings(k,v) VALUES(?,?) ON DUPLICATE KEY UPDATE v=VALUES(v)',[k,v]);
const remove=(k1,k2)=>q('DELETE FROM settings WHERE k IN (?,?)',[k1,k2]);
module.exports={get,upsert,remove};
