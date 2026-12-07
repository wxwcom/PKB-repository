// env 集中解析（T4）：进程环境变量只在此处读取
const path=require('path');
const E=process.env;
const PORT=+E.PORT||8080;
const ROOT=path.join(__dirname,'..');
const config={
  PORT,
  BASE_URL:(E.BASE_URL||`http://localhost:${PORT}`).replace(/\/$/,''),
  MAXUP:(+E.MAX_UPLOAD_MB||2048)*2**20,
  NEEDV:E.REQUIRE_VERIFY!=='0',
  TRUST_PROXY:E.TRUST_PROXY?1:false,
  ADMIN_EMAIL:E.ADMIN_EMAIL||'admin@localhost',
  ADMIN_PASSWORD:E.ADMIN_PASSWORD||'',
  DB:{host:E.DB_HOST||'localhost',port:+E.DB_PORT||3306,user:E.DB_USER||'tech',password:E.DB_PASSWORD||'change_me',database:E.DB_NAME||'techshare'},
  SMTP:{host:E.SMTP_HOST,port:+E.SMTP_PORT||465,user:E.SMTP_USER,pass:E.SMTP_PASS,from:E.SMTP_FROM||E.SMTP_USER},
  UPLOAD_DIR:path.join(ROOT,'uploads'),
  PUBLIC_DIR:path.join(ROOT,'public')
};
module.exports=config;
