// 启动初始化（T4）：建表 → 种子 → 定时清理
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const{q}=require('./pool');
const config=require('../config');
const{hash,now}=require('../lib/util');
const users=require('./repos/users');
const posts=require('./repos/posts');
const throttle=require('./repos/throttle');
const tokens=require('./repos/tokens');
const sess=require('./repos/sess');
const SCHEMA=fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8');
const{parseSchema}=require('./schema-parse');
// P0 修复：parseSchema 先剥 `--` 行注释再过滤，避免 users 建表段因前缀注释被丢弃（空库启动失败）
const initSchema=async()=>{for(const st of parseSchema(SCHEMA))await q(st)};
const seed=async()=>{
  if(!await users.hasAny()){
    const w=config.ADMIN_PASSWORD||crypto.randomBytes(9).toString('base64url');
    await users.createAdmin({email:config.ADMIN_EMAIL.toLowerCase(),pw:await hash(w),ts:now()});
    console.log(`\n首次启动 → 站长账号: admin   密码: ${w}\n（找回密码需要真实邮箱，请设置 ADMIN_EMAIL）\n`);
  }else if(config.ADMIN_PASSWORD){
    // .env 更新密码（启动时覆盖）：ADMIN_PASSWORD 非空则每次启动重置 admin 密码——兼作找回通道。
    // 注意：自助改密后请从 .env 移除该变量，否则下次重启会再次覆盖。
    const a=await users.findFirstAdmin();
    if(a){await users.setPassword(await hash(config.ADMIN_PASSWORD),a.id);
      console.log('ADMIN_PASSWORD 已应用：admin 密码已重置为 .env 中的值（自助改密后请移除该变量，防止重启覆盖）');}
  }
  if(!await posts.hasAny())await posts.seed({title:'欢迎：第一篇示例文章',tags:'入门,Markdown',summary:'在后台导入 .md 或 PDF 文件，上传图片、视频和安装包，就能发布。',body:'## 写文章\n\n在后台点「新建文章」，导入 `.md` 或 `.pdf` 文件，或直接粘贴正文。\n\n```python\nprint("hello, 技术分享站")\n```\n\n## 功能一览\n\n| 功能 | 说明 |\n|---|---|\n| 评论 | 新用户先审后发，作者与审核员收通知 |\n| 收藏 | 登录后可用 |\n| 附件 | 图片、视频内嵌，其他文件生成下载链接 |\n| PDF | 导入后自动提取文本为 Markdown |\n',ts:now(),upd:now()});
};
const startCleanup=()=>{setInterval(()=>Promise.all([throttle.cleanup(now()-86400),tokens.cleanup(now()),sess.cleanup(now())]).catch(()=>{}),36e5).unref()};
module.exports={initSchema,seed,startCleanup};
