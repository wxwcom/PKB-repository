// columns 表 SQL 收口（T5：专栏）
const{q,q1}=require('../pool');
const listAll=()=>q('SELECT id,name,intro,sort,ts FROM columns ORDER BY sort ASC,id ASC');
// 前台专栏列表：附已发布文章数（子查询，专栏数量级小、无 N+1 风险）
const listWithCounts=()=>q("SELECT c.id,c.name,c.intro,c.sort,c.ts,(SELECT COUNT(*) FROM posts p WHERE p.column_id=c.id AND p.status='pub') n FROM columns c ORDER BY c.sort ASC,c.id ASC");
const getById=id=>q1('SELECT id,name,intro,sort,ts FROM columns WHERE id=?',[id]);
const create=({name,intro,sort,ts})=>q('INSERT INTO columns(name,intro,sort,ts) VALUES(?,?,?,?)',[name,intro||'',sort||0,ts]);
const remove=id=>q('DELETE FROM columns WHERE id=?',[id]);
const countPosts=async id=>(await q1('SELECT COUNT(*) n FROM posts WHERE column_id=?',[id])).n;
// 专栏文章（分页调用方传 limit/offset）
const posts=({id,limit,offset})=>q("SELECT id,title,tags,summary,cover,views,pin,ts FROM posts WHERE column_id=? AND status=\'pub\' ORDER BY pin DESC,ts DESC LIMIT ? OFFSET ?",[id,limit,offset]);
const countPostsAll=async id=>(await q1('SELECT COUNT(*) n FROM posts WHERE column_id=? AND status=\'pub\'',[id])).n;
module.exports={listAll,listWithCounts,getById,create,remove,countPosts,posts,countPostsAll};
