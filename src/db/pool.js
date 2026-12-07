// mysql2 连接池 + q/q1 语义化封装（T4）
// q()：通用执行；写语句必须用返回值 .affectedRows 判定（禁止用 q1 做写）
// q1()：仅用于 SELECT 取单行
const mysql=require('mysql2/promise');
const config=require('../config');
const pool=mysql.createPool({
  host:config.DB.host,port:config.DB.port,
  user:config.DB.user,password:config.DB.password,
  database:config.DB.database,
  waitForConnections:true,connectionLimit:10,queueLimit:0,
  decimalNumbers:true,bigNumberStrings:false,supportBigNumbers:true,
  charset:'utf8mb4',allowPublicKeyRetrieval:true
});
const q=async(s,a=[])=>{const[r]=await pool.query(s,a);return r};
const q1=async(s,a)=>(await q(s,a))[0];
module.exports={pool,q,q1};
