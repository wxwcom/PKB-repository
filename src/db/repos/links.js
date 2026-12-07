// links 表 SQL 收口（T7：友链）
const{q,q1}=require('../pool');
const listAll=()=>q('SELECT id,name,url,intro,sort,ts FROM links ORDER BY sort ASC,id ASC');
const getById=id=>q1('SELECT id,name,url,intro,sort,ts FROM links WHERE id=?',[id]);
const create=({name,url,intro,sort,ts})=>q('INSERT INTO links(name,url,intro,sort,ts) VALUES(?,?,?,?,?)',[name,url,intro||'',sort||0,ts]);
const update=({id,name,url,intro,sort})=>q('UPDATE links SET name=?,url=?,intro=?,sort=? WHERE id=?',[name,url,intro||'',sort||0,id]);
const remove=id=>q('DELETE FROM links WHERE id=?',[id]);
module.exports={listAll,getById,create,update,remove};
