// 署名与星标文案（幂等）。
//
// 定位：本站是上游 jiangshan-map 的 GPL-3.0 派生部署。
//   - **Star 按钮指向原作者仓库**（github.com/DeanChensj/jiangshan-map），
//     标注文字也必须写原作者，不能写成本站仓库 —— 否则就是模糊署名。
//   - 「更多」菜单里的作者条目标注原作者与许可证。
//
// ⚠ 历史教训（2026-12-05 用户报障「右上角那个 github 给星星的 指向原作者」）：
//   之前这里把文案改成了 `Star xhjxhjcn/jiangshan-map on GitHub`，
//   配合 customize.js 里那句全局域名替换（把原作者仓库 URL 换成本站仓库），
//   结果首页星标按钮指向本站、文案也是本站，而专题页页脚星标指向原作者——
//   同一个站点里两个星标按钮指向不同仓库，署名也自相矛盾。
//   现在两处统一：URL 与文案都指原作者。customize.js 不再替换那条 URL。
//
// 同步上游后必须重跑：node scripts/attribution.js
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const UPSTREAM_REPO_BARE = 'DeanChensj/jiangshan-map';
const SITE_REPO_BARE = 'xhjxhjcn/jiangshan-map';

const p = path.join(ROOT, 'js/app.js');
let s = fs.readFileSync(p, 'utf8');
const before = s;

// 星标文案：一律指回原作者（无论是上游原文还是被改坏的本站版，都归一）
s = s.split(`Star ${SITE_REPO_BARE} on GitHub`).join(`Star ${UPSTREAM_REPO_BARE} on GitHub`);
// 防御：万一上游正文换了措辞，把「本站仓库 + on GitHub」的组合也掰回来
s = s.split(`Star ${SITE_REPO_BARE}`).join(`Star ${UPSTREAM_REPO_BARE}`);

// 「更多」菜单里的作者条目：上游是「More projects · deanchen.me / deanchen.me」，
// 改成明确标注原作者 + 许可证，避免读者误以为这是本站原创。
s = s.replace(
  /setMoreCopy\('sub-more-about', '[^']*', '[^']*'\);/,
  "setMoreCopy('sub-more-about', 'By DeanChensj (GPL-3.0)', '原作者 DeanChensj · GPL-3.0');"
);

if (s !== before) {
  fs.writeFileSync(p, s);
  console.log('js/app.js 已更新');
} else {
  console.log('js/app.js 无变化');
}

if (!s.includes(`Star ${UPSTREAM_REPO_BARE} on GitHub`)) {
  console.warn('⚠ js/app.js 里找不到星标文案锚点，检查上游是否改了写法');
}
