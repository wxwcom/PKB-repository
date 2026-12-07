// sensitive_words 表 SQL 收口（T4）
const{q}=require('../pool');
const listAll=()=>q('SELECT id,word FROM sensitive_words ORDER BY id');
const wordsOnly=()=>q('SELECT word FROM sensitive_words');
const add=word=>q('INSERT INTO sensitive_words(word) VALUES(?)',[word]);
const remove=id=>q('DELETE FROM sensitive_words WHERE id=?',[id]);
module.exports={listAll,wordsOnly,add,remove};
