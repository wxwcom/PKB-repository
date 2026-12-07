// tests/quality.static.test.mjs
// T9 质量基线：md() 管线序 / vendor 清单 / 移动端搜索层 / 品牌槽位 静态锁
//           + 修订 trim 单测（require.cache 内存替身）+ rev_keep 默认值
//           + XSS 强化（og escXml 五实体实测 / mchip 白名单 / md 缺库降级实测）
// 无需数据库与运行中的服务：node --test tests/quality.static.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const exists = f => fs.existsSync(path.join(ROOT, f));
const sizeOf = f => fs.statSync(path.join(ROOT, f)).size;

const libJs = read('public/lib.js');
const appJs = read('public/app.js');
const appCss = read('public/app.css');
const indexHtml = read('public/index.html');
const feedJs = read('src/routes/feed.js');
const postsRoute = read('src/routes/posts.js');
const adminRoute = read('src/routes/admin.js');
const revisionsJs = read('src/db/repos/revisions.js');

// 用 fromCharCode 构造危险字符/实体，避免源码字面量被二次转义
const LT = String.fromCharCode(60);   // <
const GT = String.fromCharCode(62);   // >
const AMP = String.fromCharCode(38);  // &
const QUOT = String.fromCharCode(34); // "
const APOS = String.fromCharCode(39); // '
const ENT = {lt: AMP + 'lt;', gt: AMP + 'gt;', amp: AMP + 'amp;', quot: AMP + 'quot;', apos: AMP + '#39;'};

// ============ Q9-a md() 渲染管线顺序锁（T8） ============
test('Q9-a md() 管线序：esc 先行 → 围栏抽取 → KaTeX 块/行内 → 块级+inl → 行内还原', () => {
  // ① esc 必须是 md() 内第一个渲染变换（对全文调用）
  assert.ok(/function md\(s\)\{[\s\S]{0,120}?let t=esc\(/.test(libJs), 'md() 开头应对全文调用 esc（XSS 第一道闸）');
  const iEsc = libJs.indexOf('let t=esc(');
  const iFence = libJs.indexOf("t=t.replace(/```(\\w*)\\n([\\s\\S]*?)```/g");
  const iKatexBlock = libJs.indexOf("t=t.replace(/\\$\\$([\\s\\S]+?)\\$\\$/g");
  const iKatexInline = libJs.indexOf("t=t.replace(/\\$([^\\s$][^$\\n]*?[^\\s$])\\$/g");
  const iInlineRestore = libJs.indexOf("return o.join('').replace(/@@I(\\d+)@@/g");
  assert.ok(iEsc > 0 && iFence > iEsc, '① esc → ② 围栏抽取（mermaid 分流）');
  assert.ok(iKatexBlock > iFence, '② 围栏 → ③ KaTeX 块级 $$');
  assert.ok(iKatexInline > iKatexBlock, '③ KaTeX 块级 → ④ KaTeX 行内 $');
  assert.ok(iInlineRestore > iKatexInline, '④ KaTeX 行内 → ⑤ 行内占位还原（末步）');
  // ② mermaid 分流 + 代码块 class 锚点
  assert.ok(libJs.includes("return '\\n@@M'+(mb.push(code)-1)+'@@\\n'"), 'mermaid 围栏应分流到 @@M 占位');
  assert.ok(libJs.includes("'<pre><code class=\"lang-'+(lang||'')+'\">'+code+'</code></pre>'"), '普通围栏进 pre>code.lang-*');
  // ③ 块级标题 id=sec-N 供 TOC；inl() 含 mchip
  assert.ok(libJs.includes('id="sec-${++secN}"'), '标题应产出 id=sec-N 供 TOC');
  assert.ok(libJs.includes('${inl(m[2])}'), '标题行内应走 inl()');
  // ④ DOM 后处理：hljs/mermaid 带 typeof 守卫，mermaid 懒加载 + strict
  assert.ok(libJs.includes("typeof hljs!=='undefined'"), 'hljs 后处理带 typeof 守卫');
  assert.ok(libJs.includes("typeof mermaid==='undefined'") && libJs.includes('mermaid.run'), 'mermaid 懒加载 + run');
  assert.ok(libJs.includes("securityLevel:'strict'"), 'mermaid 应为 strict 安全级');
});

// ============ Q9-b vendor 清单锁（T8） ============
test('Q9-b vendor 三件套+pdfjs 完整非空，各目录 VERSION.txt，未入 package.json', () => {
  const must = [
    'public/vendor/hljs/highlight.min.js',
    'public/vendor/hljs/github.min.css',
    'public/vendor/hljs/github-dark.min.css',
    'public/vendor/katex/katex.min.js',
    'public/vendor/katex/katex.min.css',
    'public/vendor/mermaid/mermaid.min.js',
    'public/vendor/pdfjs/pdf.mjs',
    'public/vendor/pdfjs/pdf.worker.mjs',
  ];
  for (const f of must) {
    assert.ok(exists(f), `缺少 vendor 文件 ${f}`);
    assert.ok(sizeOf(f) > 0, `vendor 文件为空 ${f}`);
  }
  for (const dir of ['hljs', 'katex', 'mermaid', 'pdfjs']) {
    assert.ok(exists(`public/vendor/${dir}/VERSION.txt`), `缺少 public/vendor/${dir}/VERSION.txt`);
  }
  const woff2 = fs.readdirSync(path.join(ROOT, 'public/vendor/katex/fonts')).filter(f => f.endsWith('.woff2'));
  assert.ok(woff2.length >= 20, `katex fonts woff2 应 ≥20 个，当前 ${woff2.length}`);
  // vendor 本地化：package.json 不得新增 hljs/katex/mermaid 运行时依赖
  const pkg = JSON.parse(read('package.json'));
  const deps = {...(pkg.dependencies || {}), ...(pkg.devDependencies || {})};
  for (const k of ['highlight.js', 'katex', 'mermaid']) {
    assert.ok(!(k in deps), `package.json 不应依赖 ${k}（vendor 静态引入）`);
  }
});

// ============ Q9-c 移动端搜索层 + 触控 44px 锁（T8） ============
test('Q9-c ≤880px 搜索层替代旧隐藏 + 触控 min-height:44px', () => {
  assert.ok(appCss.includes('.search-layer'), 'app.css 应有 .search-layer 搜索层');
  assert.ok(appCss.includes('.search-layer.open'), '搜索层应有 .open 展开态');
  // 旧 .search 隐藏必须有替代（搜索层），不能是「杀搜索」
  const hideSearch = (appCss.match(/\.search\{display:none\}|\.bar \.search\{display:none\}/g) || []).length;
  assert.ok(hideSearch >= 1, '≤880px 应隐藏顶栏旧搜索框');
  assert.ok(appJs.includes("getElementById('ms-toggle')") && appJs.includes("getElementById('search-layer')"), 'app.js 应有 #ms-toggle 展开 #search-layer 逻辑');
  assert.ok(appJs.includes("'sl-sf'") && appJs.includes("'sl-q'"), '搜索层表单 #sl-sf/#sl-q 应被绑定');
  assert.ok(indexHtml.includes('id="search-layer"') || indexHtml.includes('class="search-layer"'), 'index.html 应挂载搜索层节点');
  // 触控目标 ≥44px
  assert.ok(/min-height:\s*44px/.test(appCss), 'app.css 应有 min-height:44px 触控规则');
  assert.ok(appCss.includes('@media(max-width:880px)') || appCss.includes('@media (max-width:880px)'), '应有 880px 断点');
});

// ============ Q9-d 品牌槽位锁（T7） ============
test('Q9-d 品牌槽位存在，loadBrand 无「设置被忽略」型写死（允许默认兜底）', () => {
  assert.ok(indexHtml.includes('id="site-name"'), 'index.html 应有 #site-name 槽位');
  assert.ok(indexHtml.includes('id="logo-slot"'), 'index.html 应有 #logo-slot 槽位');
  assert.ok(appJs.includes('rail-name'), 'app.js 应有 #rail-name 槽位');
  assert.ok(appJs.includes('rail-logo'), 'app.js 应有 #rail-logo 槽位');
  // loadBrand/水合：槽位由 SITE.name 驱动写入，而非固定字面量
  assert.ok(/getElementById\('site-name'\)/.test(appJs) && /getElementById\('logo-slot'\)/.test(appJs), 'loadBrand 应写入 #site-name/#logo-slot');
  assert.ok(/document\.title\s*=\s*SITE\.name/.test(appJs), 'document.title 应由 SITE.name 驱动');
  // 允许 `SITE.name||'技术分享站'` 类默认兜底；禁止在水合路径里直接硬写忽略 SITE.name 的赋值
  assert.ok(!/textContent\s*=\s*'/.test(appJs) || !/textContent\s*=\s*'[^']*分享站/.test(appJs), 'loadBrand 不得把站点名写死而忽略 SITE.name');
});

// ============ Q9-e revisions.trimOld 单测（内存替身，无需 DB） ============
function loadRevisionsWithMock(rows) {
  const req = createRequire(path.join(ROOT, 'tests', 'quality.static.test.mjs'));
  const poolPath = req.resolve('../src/db/pool.js');
  const revPath = req.resolve('../src/db/repos/revisions.js');
  const mockQ = async (sql, args = []) => {
    const s = String(sql);
    if (s.startsWith('DELETE FROM post_revisions')) {
      // 语义：DELETE ... ORDER BY rev ASC LIMIT k → 删掉 rev 最小的 k 条
      const k = args[1] | 0;
      const sorted = [...rows].sort((a, b) => a.rev - b.rev);
      const drop = new Set(sorted.slice(0, k).map(r => r.rev));
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) if (drop.has(rows[i].rev)) rows.splice(i, 1);
      return {affectedRows: before - rows.length};
    }
    return {affectedRows: 0};
  };
  const mockQ1 = async (sql) => {
    if (String(sql).includes('COUNT(*)')) return {n: rows.length};
    return null;
  };
  req.cache[poolPath] = {id: poolPath, filename: poolPath, loaded: true, exports: {q: mockQ, q1: mockQ1, pool: {}}};
  delete req.cache[revPath];
  return req(revPath);
}

test('Q9-e trimOld：超 rev_keep 删最旧（rev 升序），未超限不删', async () => {
  // 51 条 → keep=50：删 1 条最旧，剩 50 条且最小 rev 变为 2
  const rows = [];
  for (let i = 1; i <= 51; i++) rows.push({pid: 1, rev: i, body: 'r' + i});
  const revisions = loadRevisionsWithMock(rows);
  const cut = await revisions.trimOld(1, 50);
  assert.equal(cut, 1, '51 条超限应恰好删 1 条');
  assert.equal(rows.length, 50, '剩余应为 keep=50 条');
  assert.equal(Math.min(...rows.map(r => r.rev)), 2, '应删除 rev 最旧的 rev=1');
  assert.equal(Math.max(...rows.map(r => r.rev)), 51, '最新 rev 应保留');
  // 未超限：keep=50 / n=50 → 不删
  const cut2 = await revisions.trimOld(1, 50);
  assert.equal(cut2, 0, '未超限不应删除');
  assert.equal(rows.length, 50);
  // 大幅超限：10 条 keep=3 → 删 7 条最旧
  const rows2 = [];
  for (let i = 1; i <= 10; i++) rows2.push({pid: 2, rev: i});
  const rev2 = loadRevisionsWithMock(rows2);
  const cut3 = await rev2.trimOld(2, 3);
  assert.equal(cut3, 7);
  assert.deepEqual(rows2.map(r => r.rev).sort((a, b) => a - b), [8, 9, 10], '应保留最新 3 条');
});

test('Q9-f rev_keep 默认值 50（settings 未设时）', () => {
  assert.ok(/const keep=\+\(await setK\('rev_keep'\)\)\|\|50/.test(postsRoute), 'posts.js 快照应 rev_keep||50');
  assert.ok(/const keep=\+\(await settings\.get\('rev_keep'\)\)\|\|50/.test(adminRoute), 'admin.js 快照应 rev_keep||50');
  assert.ok(revisionsJs.includes('ORDER BY rev ASC LIMIT'), 'trimOld 应按 rev 升序删最旧');
});

// ============ Q9-g og/escXml 五实体 + 属性嵌入锁（T8 XSS） ============
test('Q9-g escXml 五实体实测 + /p/:id og 属性嵌入走 escXml', () => {
  // 从源码抽出真实 escXml 实现并实测（不是复制品）；} 后允许行注释再换行
  const m = /const XE=\{[\s\S]*?\};[^\n]*\nconst escXml=[^\n]+/.exec(feedJs);
  assert.ok(m, 'feed.js 应包含 XE 映射与 escXml');
  const escXml = new Function(m[0] + ';return escXml;')();
  // 五实体：输入 a & b < c > d " e ' f → 输出不再含原始 < > " '，且含 5 个实体
  const out5 = escXml('a' + AMP + 'b' + LT + 'c' + GT + 'd' + QUOT + 'e' + APOS + 'f');
  assert.equal((out5.match(/&/g) || []).length, 5, '五字符应各产出一个 & 前缀实体');
  assert.ok(!out5.includes(LT) && !out5.includes(GT), '输出不应残留原始 < >');
  assert.ok(!out5.includes(QUOT) && !out5.includes(APOS), "输出不应残留原始 \" '");
  assert.ok(out5.includes(ENT.lt) && out5.includes(ENT.gt) && out5.includes(ENT.amp) && out5.includes(ENT.quot) && out5.includes(ENT.apos), '五实体形态齐备');
  assert.equal(escXml(null), '');
  // 注入串：两端尖括号转义、不含开标签
  const outImg = escXml(LT + 'img src=x onerror=alert(1)' + GT);
  assert.ok(outImg.startsWith(ENT.lt + 'img') && outImg.endsWith(ENT.gt), 'img 注入应两端转义');
  assert.ok(!outImg.includes(LT + 'img'), '不得输出原始 img 开标签');
  // 源码锁：og 四字段全部先 escXml 再嵌入双引号属性
  assert.ok(feedJs.includes("const title=escXml(p.title+' - '+name),desc=escXml(p.summary||'')"), 'og title/desc 应 escXml');
  assert.ok(feedJs.includes("const img=escXml(p.cover||''),url=escXml(config.BASE_URL+'/p/'+p.id)"), 'og image/url 应 escXml');
  assert.ok(feedJs.includes('content="' + "'+title+'" + '"'), 'og:title 双引号属性嵌入');
  assert.ok(feedJs.includes('content="' + "'+desc+'" + '"'), 'og:description 双引号属性嵌入');
  assert.ok(feedJs.includes('content="' + "'+img+'" + '"'), 'og:image 双引号属性嵌入');
  // script 跳转只嵌数字 id
  assert.ok(/location\.replace\("\/#\/p\/'\+p\.id\+'"\)/.test(feedJs), 'hash 跳转只嵌入数值 p.id');
});

// ============ Q9-h mchip 白名单锁（XSS） ============
test('Q9-h mchip 正则仅 [\\p{L}\\p{N}_]{2,20}，无 . 通配放行特殊字符', () => {
  assert.ok(libJs.includes('@([\\p{L}\\p{N}_]{2,20})'), 'lib.js mchip 应为白名单字符集');
  assert.ok(!/@\(\[\\p\{L\}\\p\{N\}_\.\]/.test(libJs), 'mchip 字符类不得含 . 通配');
  assert.ok(!/@\(\[\\p\{L\}\\p\{N\}_\]\{2,20\}\.\*/.test(libJs), 'mchip 不得用 .* 放行尾部');
  // 运行时实测：点号/引号截断不得进入 chip href
  const {md} = new Function(libJs + '\n;return {md};')();
  const out = md('x @a.bbbb y');
  assert.ok(!out.includes('mchip'), '@a.bbbb 中 . 非白名单，不应生成 chip');
  const out2 = md('x @ab' + QUOT + 'cd y');
  assert.ok(!out2.includes(QUOT + 'cd'), '引号截断后不应把引号后内容拼进 href');
  const out3 = md('ok @张三_2024 hi');
  assert.ok(out3.includes('href="#/u/张三_2024"'), '白名单内 Unicode 名应生成 chip');
});

// ============ Q9-i md() 缺库降级 XSS 实测（KaTeX/mermaid/hljs 不存在） ============
test('Q9-i md() 缺库降级：不抛异常、输出保持转义、公式降级为纯文本', () => {
  // Node 环境天然无 katex/mermaid/hljs —— 走降级路径
  assert.equal(typeof globalThis.katex, 'undefined');
  assert.equal(typeof globalThis.mermaid, 'undefined');
  assert.equal(typeof globalThis.hljs, 'undefined');
  const {md} = new Function(libJs + '\n;return {md};')();
  // ① 标签注入
  const xss = md('hi ' + LT + 'script' + GT + 'alert(1)' + LT + '/script' + GT + LT + 'img src=x onerror=alert(2)' + GT);
  assert.ok(!xss.includes(LT + 'script'), '不得输出原始 script 开标签');
  assert.ok(!xss.includes(LT + 'img'), '不得输出原始 img 开标签');
  assert.ok(xss.includes(ENT.lt + 'script' + ENT.gt), '尖括号应转义为实体');
  // ② 公式降级为转义文本（katex undefined）
  const tex = md('inline $x^2$ and block $$\\frac{a}{b}$$');
  assert.ok(tex.includes('<code>$x^2$</code>') || tex.includes('$x^2$'), '行内公式降级为纯文本');
  assert.ok(tex.includes('$$\\frac{a}{b}$$') || tex.includes('\\frac{a}{b}'), '块级公式降级为原样文本');
  assert.ok(!tex.toLowerCase().includes('katex'), '降级输出不应抛出/嵌入 katex 错误标记');
  // ③ mermaid 围栏降级：占位块存在（enhanceMd 运行时才渲染），内容已转义
  const mm = md('```mermaid\ngraph TD;A-->B\n```');
  assert.ok(mm.includes('class="mermaid"') || mm.includes('mermaid'), 'mermaid 容器占位');
  assert.ok(!mm.includes(LT + 'script'), 'mermaid 内容不得注入标签');
  // ④ 围栏代码内脚本不执行
  const fence = md('```html\n' + LT + 'script' + GT + 'alert(1)' + LT + '/script' + GT + '\n```');
  assert.ok(!fence.includes(LT + 'script' + GT + 'alert(1)'), '围栏内脚本应被 esc 管线拦截为文本');
  assert.ok(fence.includes(ENT.lt + 'script' + ENT.gt), '围栏内容应保持转义文本');
});

// ============ Q9-j 文章详情 body 回归锁（文章打不开根因） ============
test('Q9-j getVisible 必须带出 p.body/p.upd：详情接口与后台编辑器依赖，缺 body 会崩渲染/吞正文', () => {
  const postsRepo = read('src/db/repos/posts.js');
  // 详情 SELECT 必须含 p.*（body/upd 等全列），且 getVisible 走该详情串
  assert.ok(/const SELECT_DETAIL=/.test(postsRepo), '应存在 SELECT_DETAIL 详情列清单');
  assert.ok(/SELECT_DETAIL='SELECT p\.\*/.test(postsRepo) || /SELECT p\.\*,/.test(postsRepo), 'SELECT_DETAIL 应为 p.* 全列（含 body）');
  assert.ok(/getVisible=\(id,staff\)=>q1\(`\$\{SELECT_DETAIL\}/.test(postsRepo), 'getVisible 必须使用 SELECT_DETAIL（含 body）');
  // 列表 SELECT_LIST 不带 body（保持列表轻量）
  assert.ok(!/SELECT_LIST='SELECT[^']*p\.body/.test(postsRepo), '列表查询不应携带 body 大字段');
  // 前端阅读时长取 body 长度须带兜底
  assert.ok(appJs.includes("String(p.body||'').length"), 'app.js 阅读时长应对 p.body 做空值兜底');
});

// ============ Q9-k 路由加载态/错误态锁 ============
test('Q9-k route() 有 showLoading 加载态与 renderErr 错误卡，失败不再只 toast 留白', () => {
  assert.ok(appJs.includes('const showLoading='), '缺少 showLoading 加载态');
  assert.ok(appJs.includes('const renderErr='), '缺少 renderErr 错误态');
  assert.ok(appJs.indexOf('showLoading();') > 0 && appJs.indexOf('renderErr(e)') > appJs.indexOf('showLoading();'), 'route 派发应先 loading、失败 renderErr');
  assert.ok(appJs.includes('state-box'), '错误/加载态应使用 state-box 样式块');
  assert.ok(appCss.includes('.state-box'), 'app.css 应有 .state-box 样式');
});

// ============ Q9-l CSS 变量与占位符完整性 ============
test('Q9-l CSS 变量完整（--fast/--on-ac 双主题）、无 var(--card)、无嵌套渐变；logo 占位为实体', () => {
  // --fast 被 transition 使用则必须定义
  assert.ok(/--fast:\s*\.?\d/.test(appCss), ':root 应定义 --fast');
  // 暗色主题必须覆盖 --on-ac（强调色变亮后前景需换深色）
  assert.ok(/\[data-theme=dark\]\{[\s\S]*?--on-ac:/.test(appCss), 'dark 主题应覆盖 --on-ac');
  // var(--card) 未定义 → 背景透明
  assert.ok(!appCss.includes('var(--card)'), '不得引用未定义的 --card');
  // 嵌套 linear-gradient 是无效声明（排行榜第 3 名徽章曾整体失效）
  assert.ok(!/linear-gradient\(145deg,\s*linear-gradient/.test(appCss), '不允许嵌套 linear-gradient');
  // logo 占位必须实体转义（裸 </> 会被解析成空标签）
  assert.ok(!appJs.includes('<i></></i>'), 'app.js 占位不得写裸 </> 标签');
  assert.ok(!indexHtml.includes('<i></></i>'), 'index.html 占位不得写裸 </> 标签');
  assert.ok(appJs.includes('&lt;/&gt;') && indexHtml.includes('&lt;/&gt;'), '占位应为 &lt;/&gt; 实体');
  // 旧 riseIn 垃圾注入样式不得复活
  assert.ok(!appJs.includes('riseIn'), '不再注入无效 riseIn 内联样式（CSS rise/riseSoft 已承担）');
});

// ============ Q9-m 交互细节锁（留言板提及/加载更多/搜索全局绑定） ============
test('Q9-m setupMention 支持 #mb 留言板；加载更多为追加；顶栏搜索全局绑定一次', () => {
  assert.ok(/setupMention\(onPick,postId,taSel\)/.test(appJs), 'setupMention 应参数化输入框选择器');
  assert.ok(appJs.includes("setupMention(()=>{},0,'#mb')"), '留言板应绑定 #mb 的 @提及下拉');
  assert.ok(/boardPage\(pg\+1,true\)/.test(appJs), '加载更多应走追加模式（append=true）');
  assert.ok(appJs.includes("bindSearch('nav-sf','nav-q')"), '顶栏搜索应在启动时全局绑定');
});
