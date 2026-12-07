// 敏感词引擎（arch §1.6，P1-14 策略层）
// filterText 是唯一扩展入口：大小写不敏感子串扫描
// 词表由服务端缓存；增删敏感词后调 refreshWords/setWords 刷新（启动时预热）
const wordsRepo=require('../db/repos/words');
let words=[];
const setWords=list=>{words=[...new Set((list||[]).map(w=>String(w).toLowerCase().trim()).filter(Boolean))]};
// filterText(t)→{hits:[]}：命中命中的敏感词列表
const filterText=t=>{
  const s=String(t??'').toLowerCase();
  return {hits:words.filter(w=>s.includes(w))};
};
const refreshWords=async()=>setWords((await wordsRepo.wordsOnly()).map(r=>r.word));
module.exports={filterText,setWords,refreshWords};
