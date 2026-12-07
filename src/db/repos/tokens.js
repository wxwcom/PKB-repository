// tokens 表 SQL 收口（T4）：一次性令牌（验证邮箱 / 重置密码），库里只存哈希
const{q,q1}=require('../pool');
const{sha,str,now,rnd}=require('../../lib/util');
const mk=async(uid,kind,ttl)=>{const t=rnd();
  await q('DELETE FROM tokens WHERE uid=? AND kind=?',[uid,kind]);
  await q('INSERT INTO tokens(h,uid,kind,exp) VALUES(?,?,?,?)',[sha(t),uid,kind,now()+ttl]);
  return t};
// 一次性令牌消费（Bug-A 修复）：先 SELECT 拿 uid，再 DELETE 判 affectedRows（MySQL 无 RETURNING，禁用 q1 取写结果）
const use=t=>async kind=>{const h=sha(str(t));
  const r=await q1('SELECT uid FROM tokens WHERE h=? AND kind=? AND exp>?',[h,kind,now()]);
  if(!r)return null;
  const d=await q('DELETE FROM tokens WHERE h=? AND kind=?',[h,kind]);
  return d.affectedRows>0?r:null};
const cleanup=nowTs=>q('DELETE FROM tokens WHERE exp<?',[nowTs]);
module.exports={mk,use,cleanup};
