// 站内通知服务（T4）：数据库持久化（arch §7-8；JSON 列写入仅 stringify 一次）
const notifies=require('../db/repos/notifies');
const{now}=require('../lib/util');
const notify=async(uid,type,payload)=>{ // type: comment|audit|system
  try{await notifies.insert(uid,type,JSON.stringify(payload||{}),now())}catch(e){console.error('通知写入失败',e.message)}
};
module.exports={notify};
