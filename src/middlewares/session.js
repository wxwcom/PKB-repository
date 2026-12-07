// 会话中间件（T4）：cookie sid → req.tok / req.u
const sessRepo=require('../db/repos/sess');
const{sha,now}=require('../lib/util');
const session=async(req,res,next)=>{const m=/(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie||'');req.tok=m&&sha(m[1]);
  req.u=m?await sessRepo.findUserByTok(req.tok,now()):null;next()};
module.exports=session;
