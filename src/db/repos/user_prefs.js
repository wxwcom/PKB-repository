// user_prefs 表 SQL 收口（T6：邮件偏好，默认关）
const{q,q1}=require('../pool');
const get=async uid=>{const r=await q1('SELECT email_notify FROM user_prefs WHERE uid=?',[uid]);return{email_notify:r?+r.email_notify:0}};
const setEmailNotify=(uid,on)=>q('INSERT INTO user_prefs(uid,email_notify) VALUES(?,?) ON DUPLICATE KEY UPDATE email_notify=VALUES(email_notify)',[uid,on?1:0]);
module.exports={get,setEmailNotify};
