// 鉴权中间件（T4）：need/staff/boss 语义不变（arch §7-3）
const{bad}=require('../lib/util');
const need=(...r)=>(req,res,next)=>!req.u?bad(res,'请先登录',401):r.length&&!r.includes(req.u.role)?bad(res,'无权限',403):next();
const auth=need(),staff=need('admin','mod'),boss=need('admin');
module.exports={need,auth,staff,boss};
