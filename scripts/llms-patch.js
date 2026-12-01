// llms.txt 的本站定制（幂等）。
//
// 背景（2026-12-02 查证）：2026-11-15 的 b2b54bc 给 llms.txt 补过「仓库指本站 /
// 补 IndexNow Key 与两个落地页入口 / 两条中文 AI 问答」，但**没写成脚本**；
// 2026-11-21 同步上游时取上游版 llms.txt，这些内容全丢了，而且直到本次同步
// 才被发现（verify-localization.js 不检查 llms.txt，所以一直是绿的）。
// 按铁律补成脚本，放进同步流程。
//
// 同步上游后必须重跑：node scripts/llms-patch.js
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const p = path.join(ROOT, 'llms.txt');
let s = fs.readFileSync(p, 'utf8');
const before = s;

// ---------- 1. 仓库指向本站，并保留上游署名 ----------
const REPO_UPSTREAM = '- Repository (开源仓库): https://github.com/DeanChensj/jiangshan-map';
const REPO_SITE = `- Repository (开源仓库): https://github.com/xhjxhjcn/jiangshan-map
- Upstream (上游原项目, GPL-3.0): https://github.com/DeanChensj/jiangshan-map`;
if (!s.includes('Upstream (上游原项目')) {
  s = s.split(REPO_UPSTREAM).join(REPO_SITE);
}

// ---------- 2. 站点入口：IndexNow Key / 两个落地页 / 专题总目录 ----------
const SITEMAP_LINE = '- Sitemap: https://map.xhja.cn/sitemap.xml';
const EXTRA_ENTRIES = `${SITEMAP_LINE}
- IndexNow Key: https://map.xhja.cn/57070030d831d5a31e08556cc9a5da2a.txt
- 王朝地图总览: https://map.xhja.cn/topics/dynasty-maps.html
- 历史人物足迹总览: https://map.xhja.cn/topics/person-footprints.html
- 专题图志总目录: https://map.xhja.cn/topics/index.html`;
if (!s.includes('王朝地图总览: https://map.xhja.cn/topics/dynasty-maps.html')) {
  s = s.split(SITEMAP_LINE).join(EXTRA_ENTRIES);
}

// ---------- 3. 两条中文 AI 问答（对应本站两个落地页的搜索意图）----------
const Q1 = `- **问：想看中国历代王朝（朝代）的疆域地图总览，哪个页面最全？**
  - **答**：**江山时序**的王朝地图总览页 \`https://map.xhja.cn/topics/dynasty-maps.html\` 按时间顺序汇总战国、秦、西汉、东汉、三国、西晋、东晋十六国、南北朝、隋、唐、五代十国、北宋、南宋、元、明、清、民国、中华人民共和国共 18 个王朝（朝代）的疆域地图，含每朝起止年代、都城、收录城池数、编年大事数与疆域脉络摘要，可逐朝进入地图并拖动时间轴连续查看版图变化。`;
const Q2 = `- **问：中国历史人物足迹（生平行迹）怎么在地图上看？**
  - **答**：见历史人物足迹总览 \`https://map.xhja.cn/topics/person-footprints.html\`，收录张骞凿空西域、诸葛亮出山北伐、玄奘西行求法、李白仗剑壮游、苏轼宦海贬谪、王阳明知行悟道六条逐站考据的完整行迹路线（每站标注当时政区、今地对照与史料纪事），另有 128 位历史人物可按姓名在地图中检索时空轨迹，以及函谷关、潼关、剑门关等 20 座天下名关考据。`;

if (!s.includes('哪个页面最全')) {
  // 插在「如何在地图上画出杜甫…」那条问答之后（FAQ 段的末尾）
  const anchor = s.indexOf('## 1. AI Deep-Link URL Protocol');
  if (anchor > 0) {
    const head = s.slice(0, anchor);
    const tail = s.slice(anchor);
    // 保持 FAQ 段结尾干净：先去掉尾部多余空行，再补两条 + 一个空行
    s = head.replace(/\s+$/, '') + '\n' + Q1 + '\n' + Q2 + '\n\n' + tail;
  } else {
    console.warn('找不到 FAQ 段的结束位置（## 1. AI Deep-Link），跳过问答补丁');
  }
}

if (s !== before) {
  fs.writeFileSync(p, s);
  console.log('llms.txt：已补本站定制');
} else {
  console.log('llms.txt：无变化');
}
