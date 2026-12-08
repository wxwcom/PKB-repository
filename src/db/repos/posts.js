// posts 表 SQL 收口（T4/T5：作者/封面/专栏/分页/相关）
const{q,q1}=require('../pool');
const SELECT_LIST='SELECT p.id,p.title,p.tags,p.summary,p.status,p.views,p.pin,p.ts,p.uid,p.cover,p.column_id,c.name colName,(SELECT COUNT(*) FROM favs WHERE pid=p.id) fav,COALESCE(u.nickname,u.name) author,COALESCE(u.avatar,\'\') authorAvatar FROM posts p LEFT JOIN users u ON u.id=p.uid LEFT JOIN columns c ON c.id=p.column_id';
// 详情专用：必须带 p.body/p.upd（GET /api/posts/:id 与后台编辑器依赖；缺 body 会导致文章页渲染崩溃、编辑器吞正文）
const SELECT_DETAIL='SELECT p.*,COALESCE(u.nickname,u.name) author,COALESCE(u.avatar,\'\') authorAvatar,(SELECT COUNT(*) FROM favs WHERE pid=p.id) fav FROM posts p LEFT JOIN users u ON u.id=p.uid';
// 列表：kw/tag 已由调用方 likeEsc 转义；不带 page 返回裸数组（契约不变）
const buildWhere=({staffAll,kw,tag,favUid})=>{
  const a=[],w=[];
  if(!staffAll)w.push("p.status=\'pub\'");
  if(kw){a.push(`%${kw}%`);w.push(`(p.title LIKE ? OR p.body LIKE ? OR p.tags LIKE ?)`);a.push(`%${kw}%`,`%${kw}%`)}
  if(tag){a.push(`%,${tag},%`);w.push(`CONCAT(',',p.tags,',') LIKE ?`)}
  if(favUid){a.push(favUid);w.push(`p.id IN (SELECT pid FROM favs WHERE uid=?)`)}
  return{a,w};
};
const list=async opts=>{
  const{a,w}=buildWhere(opts||{});
  // P1-3：无 page 时封顶 500 条，防全量拉取把响应撑到 MB 级（前端 ALL 缓存契约不变）
  return q(`${SELECT_LIST} ${w.length?'WHERE '+w.join(' AND '):''} ORDER BY p.pin DESC,p.ts DESC LIMIT 500`,a);
};
const count=async opts=>{
  const{a,w}=buildWhere(opts||{});
  return (await q1(`SELECT COUNT(*) n FROM posts p ${w.length?'WHERE '+w.join(' AND '):''}`,a)).n;
};
const listPage=async opts=>{
  const{a,w}=buildWhere(opts||{});
  const{page=1,size=20}=opts||{};
  a.push(size,(page-1)*size);
  return q(`${SELECT_LIST} ${w.length?'WHERE '+w.join(' AND '):''} ORDER BY p.pin DESC,p.ts DESC LIMIT ? OFFSET ?`,a);
};
const getVisible=(id,staff)=>q1(`${SELECT_DETAIL} WHERE p.id=? AND (p.status=\'pub\' OR ?)`,[id,staff?1:0]);
const getAny=id=>q1('SELECT * FROM posts WHERE id=?',[id]);
const incViews=id=>q('UPDATE posts SET views=views+1 WHERE id=?',[id]);
const getMeta=id=>q1('SELECT id,title,uid FROM posts WHERE id=?',[id]);
const stats=()=>q1('SELECT COUNT(*) n,(SELECT COUNT(*) FROM posts WHERE status=\'pub\') pub FROM posts');
// P2-3：口径=「近 24h 内新建文章的历史阅读之和」（非全天阅读量）。根治需阅读流水表，属产品级改动；
// 为避免误导运营，后台展示名同步改为「今日新文阅读」。
const viewsToday=since=>q1('SELECT COALESCE(SUM(views),0) n FROM posts WHERE ts>?',[since]);
const hot=()=>q('SELECT id,title,views,ts FROM posts WHERE status=\'pub\' ORDER BY views DESC LIMIT 8');
const latest=()=>q('SELECT id,title,views,ts FROM posts WHERE status=\'pub\' ORDER BY ts DESC LIMIT 8');
const create=({title,tags,summary,body,status,pin,ts,upd,uid,cover,column_id})=>q('INSERT INTO posts(title,tags,summary,body,status,pin,ts,upd,uid,cover,column_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[title,tags,summary,body,status,pin,ts,upd,uid||1,cover||'',column_id||null]);
const update=({title,tags,summary,body,status,pin,id,cover,column_id,upd})=>q('UPDATE posts SET title=?,tags=?,summary=?,body=?,status=?,pin=?,cover=?,column_id=?,upd=? WHERE id=?',[title,tags,summary,body,status,pin,cover||'',column_id||null,upd||null,id]);
const remove=id=>q('DELETE FROM posts WHERE id=?',[id]);
const togglePin=id=>q('UPDATE posts SET pin=IF(pin=1,0,1) WHERE id=?',[id]);
const hasAny=async()=>!!await q1('SELECT 1 FROM posts');
const seed=({title,tags,summary,body,ts,upd})=>q('INSERT INTO posts(title,tags,summary,body,ts,upd,uid) VALUES(?,?,?,?,?,?,1)',[title,tags,summary,body,ts,upd]);
// 回滚：整行内容写回（title/tags/summary/body）
const restoreContent=({id,title,tags,summary,body,upd})=>q('UPDATE posts SET title=?,tags=?,summary=?,body=?,upd=? WHERE id=?',[title,tags,summary,body,upd,id]);
// 相关文章：同 tags 任一命中，≤5 篇，不含自己
const related=(id,tags)=>{
  const list=(tags||'').split(',').filter(Boolean).slice(0,5);
  if(!list.length)return q('SELECT id,title,tags,summary,cover,ts FROM posts WHERE status=\'pub\' AND id<>? ORDER BY ts DESC LIMIT 5',[id]);
  const cond=list.map(()=>'FIND_IN_SET(?,tags)').join(' OR ');
  return q(`SELECT id,title,tags,summary,cover,ts FROM posts WHERE status=\'pub\' AND id<>? AND (${cond}) ORDER BY ts DESC LIMIT 5`,[id,...list]);
};
// RSS：近 N 篇 pub
const recent=limit=>q('SELECT id,title,summary,ts FROM posts WHERE status=\'pub\' ORDER BY ts DESC LIMIT ?',[limit]);
// 个人主页：最近文章（仅公开）
const listByUser=(uid,limit)=>q('SELECT p.id,p.title,p.tags,p.summary,p.cover,p.ts,p.views,(SELECT COUNT(*) FROM favs WHERE pid=p.id) fav,COALESCE(u.nickname,u.name) author FROM posts p LEFT JOIN users u ON u.id=p.uid WHERE p.uid=? AND p.status=\'pub\' ORDER BY p.ts DESC LIMIT ?',[uid,limit]);
const countByUser=async uid=>(await q1('SELECT COUNT(*) n FROM posts WHERE uid=? AND status=\'pub\'',[uid])).n;
// 个人主页：自有文章轻量清单（精选代表作挑选器；含草稿便于作者勾选后端再校验 pub）
const listMine=(uid,limit)=>q('SELECT id,title,status,ts FROM posts WHERE uid=? ORDER BY ts DESC LIMIT ?',[uid,limit]);
// 精选代表作：按入参顺序回查（仅自己的已发布文章；失效项自然过滤）
const listFeatured=(uid,ids)=>ids.length?q(`SELECT id,title,summary,cover,ts,views FROM posts WHERE uid=? AND status=\'pub\' AND id IN (${ids.map(()=>'?').join(',')}) ORDER BY FIELD(id,${ids.map(()=>'?').join(',')})`,[uid,...ids,...ids]):Promise.resolve([]);
// 专栏上下篇
const neighbor=(column_id,ts,dir)=>q(`SELECT id,title FROM posts WHERE column_id=? AND status=\'pub\' AND ts ${dir?'>' :'<'} ? ORDER BY ts ${dir?'ASC':'DESC'} LIMIT 1`,[column_id,ts]);
module.exports={list,count,listPage,getVisible,getAny,incViews,getMeta,stats,viewsToday,hot,latest,create,update,remove,togglePin,hasAny,seed,restoreContent,related,recent,neighbor,listByUser,countByUser,listMine,listFeatured};
