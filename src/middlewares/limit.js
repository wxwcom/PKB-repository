// 限频中间件（T4）：固定窗口，key 见 arch §7-10
const throttle=require('../db/repos/throttle');
const{bad}=require('../lib/util');
const lim=(max,win,tag)=>async(req,res,next)=>await throttle.bump(`${tag}:${req.ip}`,win)>max?bad(res,'操作太频繁，请稍后再试',429):next();
module.exports={lim};
