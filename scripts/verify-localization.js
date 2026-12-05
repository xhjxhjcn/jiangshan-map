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

const checks = [
  ['index.html canonical 指向本站', /<link rel="canonical" id="lnk-canonical" href="https:\/\/map\.xhja\.cn\/" \/>/.test(indexHtml)],
  ['index.html og:url 指向本站', /<meta property="og:url" id="og-url" content="https:\/\/map\.xhja\.cn\/" \/>/.test(indexHtml)],
  ['index.html 无上游 topics 站内链接', !/href="https:\/\/deanchen\.me\/jiangshan-map\/topics\//.test(indexHtml)],
  ['index.html 自托管字体 css/fonts.css', /href="css\/fonts\.css\?v=[0-9a-f]+"/.test(indexHtml)],
  ['index.html 无 Google Fonts', !indexHtml.includes('fonts.googleapis.com')],
  ['index.html 无 vercount', !indexHtml.includes('vercount')],
  ['index.html 无 Cloudflare beacon', !indexHtml.includes('cloudflareinsights')],
  ['index.html 无 atlas_track.js', !indexHtml.includes('js/atlas_track.js')],
  ['index.html 含统计脚本 site=map', indexHtml.includes('stats.js?site=map')],
  ['index.html GitHub 指向本仓库', indexHtml.includes('github.com/xhjxhjcn/jiangshan-map')],
  ['index.html title 含「王朝地图」', /<title>[^<]*王朝地图/.test(indexHtml)],
  ['index.html keywords 含「历史人物足迹」', /name="keywords"[^>]*content="[^"]*历史人物足迹/.test(indexHtml)],
  ['index.html 隐藏目录含王朝地图落地页', indexHtml.includes('topics/dynasty-maps.html')],
  ['index.html 隐藏目录含人物足迹落地页', indexHtml.includes('topics/person-footprints.html')],
  ['app.js 星标文案指向本仓库', appJs.includes('Star xhjxhjcn/jiangshan-map')],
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
