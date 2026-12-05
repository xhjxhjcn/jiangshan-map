// map.xhja.cn 定制改造（幂等，可重复执行）
//
// 在原始 jiangshan-map 仓库上做 4 件事：
//  1) 自身地址换成 https://map.xhja.cn/（canonical / og:url / sitemap / 站内绝对链接）
//     保留上游作者的外链：作者博客、创作手记、统计端点
//  2) 字体本地化：去掉 Google Fonts，Ma Shan Zheng 子集自托管，其余回落到系统字体栈
//  3) 去掉上游第三方统计（境内外都不可靠），只留站点自身功能
//  4) GitHub 星标按钮指向本仓库
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://map.xhja.cn/';
const UPSTREAM = 'https://deanchen.me/jiangshan-map/';
const UPSTREAM_BARE = 'https://deanchen.me/jiangshan-map';
const SITE_BARE = 'https://map.xhja.cn';

const KEEP = [
  'https://deanchen.me/about/',
  'https://deanchen.me/history/atlas/2026/10/25/jiangshan-map-story.html',
  'https://stats.deanchen.me/e',
];

// ⚠ 这里的 SKIP 很重要：customize.js 会把「上游地址」全局替换成「本站地址」，
//   而 verify-localization.js 等脚本里**需要保留**上游地址作为对照字符串。
//   若被替换，检测会永久误报（2026-11-18 踩过：两项检查自相矛盾）。
//   凡是以「上游地址」为判断依据的脚本都必须列入 SKIP。
const TEXT_EXT = new Set(['.html', '.js', '.json', '.xml', '.txt', '.md', '.css', '.webmanifest', '.yml', '.jsonc']);
const SKIP = new Set([
  'scripts/customize.js', // 自己
  'scripts/verify-localization.js', // 需要上游地址做对照
  'scripts/seo-patch.js', // 同上
  'scripts/indexnow.js', // 不涉及域名替换
  'scripts/inject-stats.js',
]);

// 整目录跳过：workers/ 是上游自己部署在 Cloudflare 上的 Worker（feedback / stats），
// 本站不部署、也不调用它们（前端 js/atlas_feedback.js 里写的是 feedback.deanchen.me）。
// ⚠ 2026-12-02 踩过：之前没跳过，域名替换把 workers/feedback/test.js 里的
//    Referer: 'https://deanchen.me/jiangshan-map/?year=741' 改成了本站地址，
//    而 Worker 的允许来源清单里只有 deanchen.me，测试断言 201 直接变成 403 失败
//    （这条断言 2026-12-01 上游新加进 CI，同步后第一次跑就炸）。
const SKIP_DIRS = ['workers/'];

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue;
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// ---------- 1. 地址替换 ----------
let files = 0;
let hits = 0;
for (const file of walk(ROOT)) {
  if (!TEXT_EXT.has(path.extname(file).toLowerCase())) continue;
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  if (SKIP.has(rel)) continue;
  if (SKIP_DIRS.some((d) => rel.startsWith(d))) continue;

  const before = fs.readFileSync(file, 'utf8');
  let src = before;

  const guards = [];
  KEEP.forEach((u, i) => {
    if (src.includes(u)) {
      const token = `\u0000KEEP${i}\u0000`;
      src = src.split(u).join(token);
      guards.push([token, u]);
    }
  });

  const n = src.split(UPSTREAM).length - 1 + (src.split(UPSTREAM_BARE).length - 1);
  src = src.split(UPSTREAM).join(SITE).split(UPSTREAM_BARE).join(SITE_BARE);
  for (const [token, u] of guards) src = src.split(token).join(u);

  if (src !== before) {
    fs.writeFileSync(file, src);
    files++;
    hits += n;
  }
}
console.log(`地址：${files} 个文件、${hits} 处 -> ${SITE}`);

// ---------- 2/3/4. index.html ----------
const idxPath = path.join(ROOT, 'index.html');
let html = fs.readFileSync(idxPath, 'utf8');
const beforeHtml = html;

// 字体：整块换掉。上游有两代写法，都要认得：
//   旧版：<link href="https://fonts.googleapis.com/css2?..." ...>
//   新版(#490)：<link data-font-href="https://fonts.googleapis.com/css2?..." ...>
// 新版只是「延迟激活」Google Fonts，境内依然下载不到，所以照样换成自托管。
const LOCAL_FONT_BLOCK =
  '  <!-- 字体自托管：Ma Shan Zheng 只保留站内用到的字形子集（17.6 KB）；\n' +
  '       Noto Serif SC / Noto Sans SC 的全量中文分片有几百个文件，会撑爆静态站文件上限，\n' +
  '       因此不下载，交给 css/style.css 里的系统字体栈（宋体 / 雅黑 / PingFang）兜底。 -->\n' +
  '  <link rel="preload" href="assets/fonts/ma-shan-zheng.woff2" as="font" type="font/woff2" crossorigin />\n' +
  '  <link rel="stylesheet" href="css/fonts.css?v=1" />\n';

let fontReplaced = false;
// 最稳：逐行删掉任何引用 Google Fonts 的 <link>（href= 或 data-font-href= 都算），
// 以及紧邻的「Webfonts must not block...」注释块。上游可能把 link 拆散、中间插注释，
// 用大正则整块匹配容易漏（2026-11-21 就漏了一条 Ma Shan Zheng）。
//
// ⚠ 上游的字体注释是**多行**的（2026-12-05 用户报障）：
//       <!-- Webfonts must not block rendering or hang sockets ... (e.g. Mainland China):
//            system fonts in css/style.css show first, and js/app.js activates ... -->
//   旧代码只删「<!-- Webfonts must not block …」那一行，删掉首行后，
//   第二行（带 --> 的正文行）变成裸文本留在 <head> 里，浏览器把它当内容渲染，
//   页面最顶上就多出一行 `system fonts in css/style.css show first, ... -->`。
//
//   而且这个残行会**跨版本残留**：本轮跑脚本时首行已经不在（上一轮被删了），
//   所以「找到首行再吃整块」的逻辑匹配不到任何东西。必须按残行自身特征精确识别。
//
//   ⚠ 不要写「见到以 --> 结尾又没 <!-- 的行就删」这种兜底规则：
//     多行注释的收尾行本来就不含 <!--，那样会把**我们自己**那条字体注释的
//     收尾行（`因此不下载，交给 css/style.css ... -->`）一起删掉，
//     导致注释不闭合、把整个 <head> 后面的内容全吞进注释里（2026-12-05 踩过）。

// (a) 整块吃掉「<!-- Webfonts must not block … -->」多行注释（首行还在的情况）
{
  const lines0 = html.split('\n');
  const kept0 = [];
  for (let i = 0; i < lines0.length; i++) {
    if (/^\s*<!--\s*Webfonts must not block/.test(lines0[i])) {
      if (!/-->/.test(lines0[i])) {
        while (i + 1 < lines0.length && !/-->/.test(lines0[i + 1])) i++;
        i++; // 跳过收尾行
      }
      continue;
    }
    kept0.push(lines0[i]);
  }
  html = kept0.join('\n');
}

// (b) 删除掉队的收尾残行：只认这条注释的正文特征，不做通用扫描
{
  const ORPHAN_RE = /^\s*system fonts in css\/style\.css show first.*-->\s*$/;
  const lines1 = html.split('\n');
  const kept1 = lines1.filter((l) => !ORPHAN_RE.test(l));
  if (kept1.length !== lines1.length) {
    console.log('字体：已清掉上游注释的掉队残行');
  }
  html = kept1.join('\n');
}

const lines = html.split('\n');
const kept = [];
for (const line of lines) {
  if (/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(line)) continue;
  kept.push(line);
}
html = kept.join('\n');

// 在 css/style.css 那条 link 之前插入自托管块（若还没有）
if (!html.includes('css/fonts.css')) {
  const cssLink = html.match(/^\s*<link rel="stylesheet" href="css\/style\.css[^>]*>\s*$/m);
  if (cssLink) {
    html = html.replace(cssLink[0], LOCAL_FONT_BLOCK + cssLink[0]);
    fontReplaced = true;
  }
}
console.log(fontReplaced ? '字体：已改为自托管' : '字体：已是自托管或未匹配');

// 统计：上游 #490 也改了格式（beacon 变成 data- 属性延迟加载），
// 且 #490 之后 atlas_track.js 单独一行、vercount / cloudflare 不再固定成三连。
// 目标不变：这三个上游统计一个都不要。
const beforeAnalytics = html;
// 删掉所有指向统计的 <script>（无论 href 还是 data-href，无论 vercount / atlas_track / cloudflare）
html = html
  .split('\n')
  .filter((line) => {
    if (/atlas_track\.js/.test(line)) return false;
    if (/events\.vercount\.one/.test(line)) return false;
    if (/cloudflareinsights\.com/.test(line)) return false;
    return true;
  })
  .join('\n');
// 清掉可能残留的「Analytics:」注释行
html = html.replace(/^\s*<!-- Analytics:[^\n]*-->\n/gm, '');
if (html !== beforeAnalytics) {
  console.log('统计：已移除 vercount / atlas_track / Cloudflare beacon');
} else {
  console.log('统计：未匹配（可能已改过）');
}

// GitHub 星标按钮 / 「更多」菜单里的仓库链接：**指向原作者仓库**，不要改成本站。
//
// 历史：这里原先是一行全局替换，把 index.html 里所有
//   https://github.com/DeanChensj/jiangshan-map
// 统统换成本站仓库，理由是「星标按钮指向本仓库」。但那是个判断失误：
//   1) 本站是 GPL-3.0 派生部署，Star 应该给**原作者**的项目（这也是最基本的署名）；
//   2) 两处链接的**标注文字**本来就是 `DeanChensj/jiangshan-map · ★ Star`
//      （js/app.js 的 setMoreCopy 里写死的），链接却跳去本站仓库，自相矛盾；
//   3) 专题页（topics/*.html）的 footer-star-pill 由上游生成器产出，一直指的是
//      DeanChensj/jiangshan-map —— 于是首页和专题页的星标按钮指向不同仓库。
// 2026-12-05 用户明确要求：右上角星标指向原作者。故此处不再做任何替换。
//
// 如果将来确实需要放一个「本站仓库」入口，请单独加一处并写清标注，
// 不要用全局替换覆盖上游的署名链接。
//
// ⚠ 这个检查必须放在「地址替换」之后、且此时 index.html 还没被其它脚本改过：
//   上游 index.html 里原本两处链接都是 DeanChensj/jiangshan-map，
//   若这里已经查不到，说明上游改了写法或域名替换越界了，都要立刻发现。
if (!html.includes('https://github.com/DeanChensj/jiangshan-map')) {
  console.warn('⚠ 星标按钮：index.html 里找不到原作者仓库链接，检查上游是否改了写法');
}

// ---------- 反镜像守卫：把本站登记为「官方站」----------
// 上游 #629（2026-12-04）在 <head> 最前面加了一段 #atlas-wrapper-guard 内联脚本：
//   命中小程序 web-view / 跨域非 embed iframe → 硬拦截；
//   命中「不在 OFFICIAL_HOSTS 里的域名」 → 判定为第三方镜像，页面顶部挂一条
//   **不可关闭**的横幅：「第三方部署或镜像站点 · 唯一官方站 deanchen.me/jiangshan-map」。
//
// ⚠ 危险点：OFFICIAL_HOSTS 里只有 deanchen.me / localhost / 127.0.0.1 / file:，
//   **没有 map.xhja.cn**。照原样上线，本站自己会被判成镜像站，
//   每个访客都会被告知「你在镜像站上，请去 deanchen.me」——等于给自家站点挂了个
//   「非官方」标签，还把流量往外送。2026-12-05 同步时发现（verify-localization
//   当时查不出来，因为它是新加的逻辑）。
//
// 处理：把本站域名登记进 OFFICIAL_HOSTS，并把镜像横幅文案里指向上游的地址改成本站。
// 上游的「小程序硬拦截 / 跨域 iframe 硬拦截 / ?embed=1 放行」逻辑一概保留不动。
{
  const beforeGuard = html;
  const GUARD_ANCHOR = `      var OFFICIAL_HOSTS = {
        'deanchen.me': 1,
        'www.deanchen.me': 1,`;
  const GUARD_WITH_SITE = `      var OFFICIAL_HOSTS = {
        // 本站部署（map.xhja.cn）就是官方站，必须登记，否则自家域名会被判成镜像
        'map.xhja.cn': 1,
        'www.map.xhja.cn': 1,
        'deanchen.me': 1,
        'www.deanchen.me': 1,`;

  if (html.includes(GUARD_ANCHOR)) {
    html = html.replace(GUARD_ANCHOR, GUARD_WITH_SITE);
    console.log('反镜像守卫：已把 map.xhja.cn 登记为官方站');
  } else if (html.includes(`'map.xhja.cn': 1,`)) {
    console.log('反镜像守卫：本站域名已在白名单');
  } else if (html.includes('#atlas-wrapper-guard')) {
    console.warn('⚠ 反镜像守卫：找到守卫脚本但 OFFICIAL_HOSTS 结构变了，需更新 customize.js');
  } else {
    console.log('反镜像守卫：上游本版没有该脚本');
  }

  // 镜像横幅文案里的上游地址 → 本站（守卫生效时，指向本站才合理）
  html = html
    .split('唯一免费官方站：deanchen.me/jiangshan-map')
    .join('唯一免费官方站：map.xhja.cn')
    .split('Official free site: deanchen.me/jiangshan-map')
    .join('Official free site: map.xhja.cn')
    .split('唯一免費官方站：deanchen.me/jiangshan-map')
    .join('唯一免費官方站：map.xhja.cn');

  if (html !== beforeGuard) {
    console.log('反镜像守卫：横幅文案已指回本站');
  }
}

if (html !== beforeHtml) fs.writeFileSync(idxPath, html);

// ---------- 字体样式表 ----------
fs.mkdirSync(path.join(ROOT, 'assets/fonts'), { recursive: true });
fs.writeFileSync(
  path.join(ROOT, 'css/fonts.css'),
  `/* 站内自托管字体：替代 Google Fonts，境内可直接访问。
   Ma Shan Zheng 只保留站点实际用到的字符子集，17.6 KB。 */
@font-face {
  font-family: 'Ma Shan Zheng';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url('../assets/fonts/ma-shan-zheng.woff2') format('woff2');
}
`
);

console.log('完成');
