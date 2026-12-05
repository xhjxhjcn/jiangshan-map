// 合并上游后，逐项核对本站的定制改动是否还在。
// 用法: node scripts/verify-localization.js
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const indexHtml = read('index.html');
const appJs = read('js/app.js');
const robots = read('robots.txt');
const sitemap = read('sitemap.xml');
const llms = read('llms.txt');

// head 里出现「非标签、非注释」的行 = 会直接显示在页面上方的裸文本。
// 做法：取 <head>…</head>，去掉 <script>/<style>/<注释> 后，剩下的行若既不以 < 开头
// 也不是空行，就是裸文本（HTML 注释块内部的正文行会被上面的注释清理一并去掉）。
function headHasNoBareText(html) {
  const a = html.indexOf('<head>');
  const b = html.indexOf('</head>');
  if (a < 0 || b < 0) return false;
  let head = html.slice(a + '<head>'.length, b);
  head = head
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<!--[\s\S]*?-->/g, ''); // 整块去掉完整注释（含多行）
  const bare = head
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('<'));
  if (bare.length) console.log('  ⚠ head 裸文本：', bare.slice(0, 3).map((s) => s.slice(0, 60)));
  return bare.length === 0;
}

const checks = [
  ['index.html canonical 指向本站', /<link rel="canonical" id="lnk-canonical" href="https:\/\/map\.xhja\.cn\/" \/>/.test(indexHtml)],
  ['index.html og:url 指向本站', /<meta property="og:url" id="og-url" content="https:\/\/map\.xhja\.cn\/" \/>/.test(indexHtml)],
  ['index.html 无上游 topics 站内链接', !/href="https:\/\/deanchen\.me\/jiangshan-map\/topics\//.test(indexHtml)],
  ['index.html 自托管字体 css/fonts.css', /href="css\/fonts\.css\?v=[0-9a-f]+"/.test(indexHtml)],
  ['index.html 无 Google Fonts', !indexHtml.includes('fonts.googleapis.com')],
  ['index.html 无 vercount', !indexHtml.includes('vercount')],
  ['index.html 无 Cloudflare beacon', !indexHtml.includes('cloudflareinsights')],
  // 2026-12-05 用户报障：页面最顶上冒出一行 `system fonts in css/style.css show first,
  // ... -->`。成因是 customize.js 只删了上游多行字体注释的首行，第二行掉队成裸文本。
  // 这条同时守两件事：那段注释的残行不许出现，且 head 里不许有裸文本。
  ['index.html 无上游字体注释残行', !indexHtml.includes('system fonts in css/style.css show first')],
  ['index.html head 内无裸文本', headHasNoBareText(indexHtml)],
  ['index.html 无 atlas_track.js', !indexHtml.includes('js/atlas_track.js')],
  ['index.html 含统计脚本 site=map', indexHtml.includes('stats.js?site=map')],
  // 2026-12-05 用户要求：右上角星标指向原作者。
  // 之前这条是「GitHub 指向本仓库」（配合 customize.js 的全局替换 + attribution.js 改文案），
  // 结果是首页星标指向本站、专题页页脚星标指向原作者，同一站点两处不一致，署名也自相矛盾。
  // 现在两个方向都检查：星标必须指原作者，且 index.html 里不该再有「本站仓库」的星标入口。
  ['index.html 星标指向原作者仓库', /id="act-github-star"[^>]*href="https:\/\/github\.com\/DeanChensj\/jiangshan-map"/.test(indexHtml)],
  ['app.js 星标文案指向原作者', appJs.includes('Star DeanChensj/jiangshan-map on GitHub')],
  ['index.html title 含「王朝地图」', /<title>[^<]*王朝地图/.test(indexHtml)],
  ['index.html keywords 含「历史人物足迹」', /name="keywords"[^>]*content="[^"]*历史人物足迹/.test(indexHtml)],
  ['index.html 隐藏目录含王朝地图落地页', indexHtml.includes('topics/dynasty-maps.html')],
  ['index.html 隐藏目录含人物足迹落地页', indexHtml.includes('topics/person-footprints.html')],
  ['app.js 署名含原作者', appJs.includes('原作者 DeanChensj')],
  ['app.js baseSiteUrl 指向本站', /baseSiteUrl = 'https:\/\/map\.xhja\.cn\/'/.test(appJs)],
  ['robots.txt Sitemap 指本站', robots.includes('Sitemap: https://map.xhja.cn/sitemap.xml')],
  ['sitemap.xml 全部指向本站', !sitemap.includes('https://deanchen.me/')],
  ['sitemap.xml 含王朝地图页', sitemap.includes('/topics/dynasty-maps.html')],
  ['sitemap.xml 含人物足迹页', sitemap.includes('/topics/person-footprints.html')],
  ['落地页存在: dynasty-maps', fs.existsSync(path.join(ROOT, 'topics/dynasty-maps.html'))],
  ['落地页存在: person-footprints', fs.existsSync(path.join(ROOT, 'topics/person-footprints.html'))],
  ['字体文件存在', fs.existsSync(path.join(ROOT, 'assets/fonts/ma-shan-zheng.woff2'))],
  ['IndexNow key 文件存在', fs.readdirSync(ROOT).some((f) => /^[0-9a-f]{32}\.txt$/.test(f))],
  // ---- 以下三项 2026-12-02 补：之前不检查，定制静默丢失半个月没人发现 ----
  ['llms.txt 仓库指向本站', llms.includes('github.com/xhjxhjcn/jiangshan-map')],
  ['llms.txt 含落地页入口', llms.includes('topics/dynasty-maps.html') && llms.includes('topics/person-footprints.html')],
  // 专题页模板自带上游 vercount + Cloudflare beacon，由 build-topic-pages.js 统一清掉。
  // 这里抽查专题总目录；全量结果另外用 grep 复核（见 SYNC-UPSTREAM.md）。
  [
    '专题页无上游第三方统计',
    (() => {
      const f = path.join(ROOT, 'topics/index.html');
      if (!fs.existsSync(f)) return false;
      const t = fs.readFileSync(f, 'utf8');
      return !t.includes('vercount') && !t.includes('cloudflareinsights');
    })(),
  ],
  // ---- 2026-12-05 补：上游 #629 新增反镜像守卫 ----
  // 守卫把「不在 OFFICIAL_HOSTS 里的域名」判定为第三方镜像，挂不可关闭的横幅。
  // 上游白名单里只有 deanchen.me / localhost / file:，本站域名不在其中 ——
  // 不处理的话，map.xhja.cn 自己会被挂上「这是镜像站，请去 deanchen.me」的横幅。
  // 这里做**行为级**验证：真的把守卫脚本跑起来，断言本站被放行、镜像站才告警。
  [
    '反镜像守卫放行本站域名',
    (() => {
      const m = indexHtml.match(/<script id="atlas-wrapper-guard">([\s\S]*?)<\/script>/);
      if (!m) return true; // 上游本版没有该脚本，不算丢失
      const vm = require('vm');
      const sandbox = {
        window: {},
        document: {
          documentElement: { classList: { add() {}, remove() {} } },
          addEventListener() {},
          getElementById: () => null,
          createElement: () => ({ classList: { add() {} }, style: {}, setAttribute() {}, appendChild() {} }),
          body: null,
        },
        navigator: { userAgent: 'Mozilla/5.0 (iPhone) Safari/604.1' },
        location: { hostname: 'map.xhja.cn', protocol: 'https:', search: '' },
        URLSearchParams,
      };
      sandbox.window = sandbox;
      sandbox.self = sandbox;
      sandbox.top = sandbox;
      vm.runInNewContext(m[1], sandbox, { filename: 'atlas-wrapper-guard' });
      const g = sandbox.__ATLAS_WRAPPER_GUARD;
      if (!g || typeof g.detectWrapperContext !== 'function') return false;
      const base = {
        ua: 'Mozilla/5.0 (iPhone) Safari/604.1',
        referrer: '',
        hostname: 'map.xhja.cn',
        protocol: 'https:',
        search: '',
        inIframe: false,
        sameOriginTop: true,
        wxjsEnv: '',
        miniProgramBridge: false,
      };
      const selfVerdict = g.detectWrapperContext(base);
      const mirrorVerdict = g.detectWrapperContext({ ...base, hostname: 'some-mirror.example' });
      return (
        selfVerdict === null &&
        mirrorVerdict &&
        mirrorVerdict.kind === 'mirror' &&
        g.OFFICIAL_ORIGIN === 'https://map.xhja.cn/'
      );
    })(),
  ],
];

let bad = 0;
for (const [name, ok] of checks) {
  if (!ok) bad++;
  console.log(`${ok ? '  OK  ' : '  LOST'}  ${name}`);
}
console.log(`\n${checks.length - bad}/${checks.length} 项通过`);
process.exit(bad ? 1 : 0);
