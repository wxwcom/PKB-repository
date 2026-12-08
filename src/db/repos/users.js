// users 表 SQL 收口（T4/T5/T11：昵称/头像/签名/自助改密改邮）
const{q,q1}=require('../pool');
const{likeEsc}=require('../../lib/util');
// 注册（普通用户）
const insert=({name,email,pw,verified,ts})=>q('INSERT INTO users(name,email,pw,verified,ts) VALUES(?,?,?,?,?)',[name,email,pw,verified,ts]);
// 后台建用户（verified 强制 1）
const insertWithRole=({name,email,pw,role,ts})=>q('INSERT INTO users(name,email,pw,role,verified,ts) VALUES(?,?,?,?,1,?)',[name,email,pw,role,ts]);
// 首次启动建站长
const createAdmin=({email,pw,ts})=>q("INSERT INTO users(name,email,pw,role,verified,ts) VALUES('admin',?,?, 'admin',1,?)",[email,pw,ts]);
const hasAny=async()=>!!await q1('SELECT 1 FROM users');
const findByLogin=id=>q1('SELECT * FROM users WHERE LOWER(name)=? OR email=?',[id.toLowerCase(),id.toLowerCase()]);
const findByEmail=m=>q1('SELECT * FROM users WHERE email=?',[m]);
const findByName=n=>q1('SELECT id,name,nickname,avatar,sign,bio,banner,links,skills,featured,notice,theme,show_activity,share_title,share_desc,gallery,allow_msg,role,ts FROM users WHERE name=?',[n]);
const findFirstAdmin=()=>q1("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");
const findById=id=>q1('SELECT id,name,nickname,avatar,sign,role,email,verified,ts FROM users WHERE id=?',[id]);
const findUnverified=id=>q1('SELECT * FROM users WHERE (LOWER(name)=? OR email=?) AND NOT verified',[id.toLowerCase(),id.toLowerCase()]);
const setVerified=id=>q('UPDATE users SET verified=1 WHERE id=?',[id]);
const setPasswordAndVerified=(pw,id)=>q('UPDATE users SET pw=?,verified=1 WHERE id=?',[pw,id]);
const setPassword=(pw,id)=>q('UPDATE users SET pw=? WHERE id=?',[pw,id]);
const setEmailVerified=(email,id)=>q('UPDATE users SET email=?,verified=1 WHERE id=?',[email,id]);
const setProfile=({nickname,sign,id})=>q('UPDATE users SET nickname=?,sign=? WHERE id=?',[nickname,sign,id]);
const setHomepage=({bio,banner,links,skills,featured,notice,theme,show_activity,share_title,share_desc,gallery,allow_msg,id})=>q('UPDATE users SET bio=?,banner=?,links=?,skills=?,featured=?,notice=?,theme=?,show_activity=?,share_title=?,share_desc=?,gallery=?,allow_msg=? WHERE id=?',[bio,banner,links,skills,featured,notice,theme,show_activity,share_title,share_desc,gallery,allow_msg,id]);
const setAvatar=(avatar,id)=>q('UPDATE users SET avatar=? WHERE id=?',[avatar,id]);
const setBanner=(banner,id)=>q('UPDATE users SET banner=? WHERE id=?',[banner,id]);
const emailExists=async email=>!!await q1('SELECT 1 FROM users WHERE email=?',[email]);
// @提及候选：模糊匹配 name/nickname，≤8（kw 经 likeEsc 防 %/_ 放宽匹配）
const searchMention=(kw,limit)=>{const e=likeEsc(kw)+'%';return q('SELECT name,nickname,avatar FROM users WHERE (name LIKE ? OR nickname LIKE ?) AND banned=0 ORDER BY name LIMIT ?',[e,e,limit])};
const listAll=()=>q('SELECT id,name,email,role,verified,mute_until,banned,ban_reason,ts FROM users ORDER BY id');
const setRole=(role,id)=>q("UPDATE users SET role=? WHERE id=? AND role<>'admin'",[role,id]);
const remove=id=>q("DELETE FROM users WHERE id=? AND role<>'admin'",[id]);
const stats=newerThan=>q1('SELECT COUNT(*) n,(SELECT COUNT(*) FROM users WHERE ts>?) new FROM users',[newerThan]);
const staffIds=excludeId=>q("SELECT id FROM users WHERE role IN ('admin','mod') AND id<>?",[excludeId]);
const staffEmails=excludeEmail=>q("SELECT email FROM users WHERE role IN ('admin','mod') AND email IS NOT NULL AND email<>'' AND email<>?",[excludeEmail||'']);
// 按用户名列表取（@提及批量）
const findManyByNames=names=>{
  if(!names.length)return Promise.resolve([]);
  return q(`SELECT id,name,nickname,avatar,email FROM users WHERE name IN (${names.map(()=>'?').join(',')}) AND banned=0`,names);
};
module.exports={insert,insertWithRole,createAdmin,hasAny,findByLogin,findByEmail,findByName,findFirstAdmin,findById,findUnverified,setVerified,setPasswordAndVerified,setPassword,setEmailVerified,setProfile,setHomepage,setAvatar,setBanner,emailExists,searchMention,listAll,setRole,remove,stats,staffIds,staffEmails,findManyByNames};
