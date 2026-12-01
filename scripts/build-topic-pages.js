// 重建 topics/*.html（本站没有构建步骤，必须把生成结果入库）+ 重建两个本站落地页。
//
// 为什么必须有这个脚本（2026-12-02 踩坑）：
//   上游 #504「build static topic HTML on deploy instead of committing to git」
//   把 topics/*.html 从仓库里删掉、写进 .gitignore，改成 GitHub Pages / ESA 构建时生成。
//   本站在 ESA 是「纯静态、buildCommand 为空」，没有构建步骤，
//   所以 topics/*.html 必须由我们在本地生成并提交。
//
//   后果有两个，都必须由本脚本处理：
//   1) 合并上游时 topics/*.html 全是 modify/delete 冲突（上游删、我们改）。
//      按既定流程取「我们这边」保留旧文件，再整体重建，不要逐块手工解。
//   2) 上游生成器 scripts/build_seo_topics.js 在 runWrite() 里会
//      **删除 topics/ 下任何不在它输出清单里的 .html** ——
//      我们独有的 dynasty-maps.html / person-footprints.html 每次都会被删掉。
//      所以生成完必须立刻跑 build-landing-pages.js 把它们补回来。
//
// 另外：上游 .gitignore 新增了 /topics/*.html，新生成的页面（about.html 等）
// 会被忽略、提交不上去、线上 404。本脚本负责把这条忽略规则去掉。
//
// 幂等，可重复执行。顺序：customize.js 之后、patch-test-assertions.js 之前。
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;

// ---------- 1. 放开 .gitignore 对 topics/*.html 的忽略 ----------
{
  const p = path.join(ROOT, '.gitignore');
  const src = fs.readFileSync(p, 'utf8');
  const out = src
    .split('\n')
    .filter((line) => line.trim() !== '/topics/*.html')
    .join('\n');
  if (out !== src) {
    fs.writeFileSync(p, out);
    console.log('.gitignore：已移除 /topics/*.html（本站无构建步骤，生成结果必须入库）');
  } else {
    console.log('.gitignore：无 /topics/*.html 规则');
  }
}

// ---------- 2. 打两颗生成器补丁 ----------
// (a) 首页没有 Google Fonts 时不抛错（见下）
// (b) sitemap 去重正则不能写死上游域名（见下）
{
  const p = path.join(ROOT, 'scripts/topics/sync_site.js');
  let s = fs.readFileSync(p, 'utf8');

  // (a) generateAllOutputs() 在生成阶段就会调 computeIndexHtml()，后者硬断言：
  //     throw new Error('Could not find Google Fonts stylesheet link block in index.html');
  // 本站首页字体早已自托管（customize.js 删掉了那两个 <link>），这条断言必炸，
  // 生成器整体跑不起来。改成「找到就重算、找不到就跳过」。
  const FONT_OLD = `  if (!fontRegex.test(html)) {
    throw new Error('Could not find Google Fonts stylesheet link block in index.html');
  }
  html = html.replace(fontRegex, fontLinksBlock);`;
  const FONT_NEW = `  // 本站（map.xhja.cn）字体自托管，index.html 里没有 Google Fonts <link>：
  // 找不到就跳过（见 scripts/build-topic-pages.js），不要抛错中断 topics 生成。
  if (fontRegex.test(html)) {
    html = html.replace(fontRegex, fontLinksBlock);
  }`;

  // (b) 上游的去重正则写死了自己的域名：
  //       /https:\/\/deanchen\.me\/jiangshan-map\/topics\/[^<]*/
  //     而 customize.js 的域名替换是**字面量**替换，匹配不到这条带反斜杠转义的写法，
  //     所以它在本站永远不生效 —— 后果是 computeSitemapXml() 每跑一次就往 sitemap.xml
  //     里再追加一遍全部 topics URL（本站实测：核心测试的「CRLF 幂等」断言直接失败）。
  //     改成域名无关：/topics/ 下的 URL 一律先清再写，才真正幂等。
  const SM_HOST_OLD = 'https:\\/\\/deanchen\\.me\\/jiangshan-map\\/topics\\/';
  const SM_HOST_NEW = 'https?:\\/\\/[^<]*\\/topics\\/';

  // (c) 把本站两个落地页写进生成器的 sitemap 清单。
  //     否则生成器不知道它们存在：每跑一次 `--check`（CI 里就是这一步）都会因为
  //     「生成的 sitemap 里没有 dynasty-maps / person-footprints」判成 stale。
  const SM_ANCHOR = `    { loc: \`\${BASE_URL}/topics/about-en.html\`, priority: '0.91' },`;
  const SM_ANCHOR_NEW = `${SM_ANCHOR}
    // 本站独有落地页（上游没有），见 scripts/build-landing-pages.js
    { loc: \`\${BASE_URL}/topics/dynasty-maps.html\`, priority: '1.0' },
    { loc: \`\${BASE_URL}/topics/person-footprints.html\`, priority: '1.0' },`;

  // (d) LASTMOD 跟着同步日期走。它在 scripts/topics/config.js 里，CI 的 --check 与
  //     本地生成读的是同一个值，改这里两边就一致了。每次同步自动刷新。
  const today = new Date().toISOString().slice(0, 10);
  const cfgPath = path.join(ROOT, 'scripts/topics/config.js');
  const cfg = fs.readFileSync(cfgPath, 'utf8');
  const LASTMOD_RE = /const LASTMOD = '\d{4}-\d{2}-\d{2}';/;
  const cfgNext = LASTMOD_RE.test(cfg) ? cfg.replace(LASTMOD_RE, `const LASTMOD = '${today}';`) : cfg;
  let cfgChanged = false;
  if (cfgNext !== cfg) {
    fs.writeFileSync(cfgPath, cfgNext);
    cfgChanged = true;
    console.log(`生成器补丁：LASTMOD -> ${today}`);
  } else if (LASTMOD_RE.test(cfgNext)) {
    console.log('生成器补丁：LASTMOD 已是今天');
  }

  let patched = 0;
  if (s.includes(FONT_OLD)) {
    s = s.replace(FONT_OLD, FONT_NEW);
    patched++;
    console.log('生成器补丁：首页无 Google Fonts 时跳过字体重写');
  } else if (s.includes(FONT_NEW)) {
    console.log('生成器补丁：字体重写已是可跳过版本');
  } else {
    console.error('✗ scripts/topics/sync_site.js 的字体断言又变写法了，需更新本补丁');
    process.exit(1);
  }

  if (s.includes(SM_HOST_OLD)) {
    s = s.split(SM_HOST_OLD).join(SM_HOST_NEW);
    patched++;
    console.log('生成器补丁：sitemap 去重正则改为域名无关（原先只认上游域名，本站永不生效）');
  } else if (s.includes(SM_HOST_NEW)) {
    console.log('生成器补丁：sitemap 去重正则已是域名无关版本');
  } else {
    console.error('✗ scripts/topics/sync_site.js 的 sitemap 去重正则又变写法了，需更新本补丁');
    process.exit(1);
  }

  if (!s.includes('topics/dynasty-maps.html')) {
    if (!s.includes(SM_ANCHOR)) {
      console.error('✗ scripts/topics/sync_site.js 的 topicUrls 清单又变写法了，需更新本补丁');
      process.exit(1);
    }
    s = s.replace(SM_ANCHOR, SM_ANCHOR_NEW);
    patched++;
    console.log('生成器补丁：sitemap 清单补入本站两个落地页');
  } else {
    console.log('生成器补丁：sitemap 清单已含本站落地页');
  }

  if (patched) fs.writeFileSync(p, s);
  if (cfgChanged) console.log('（config.js 的 LASTMOD 已同步）');
}

// ---------- 3. 用生成器重建 topics/*.html ----------
// ⚠ 不能直接跑 `node scripts/build_seo_topics.js --html-only`：那还会连带重写
// sitemap.xml / llms.txt / index.html（会把 Google Fonts 写回首页、把域名写回上游）。
// 这里只取 allTopicPages，按上游 runWrite() 的 --html-only 分支逻辑自己写盘。
{
  const { generateAllOutputs } = require('./build_seo_topics');
  const { TOPICS_DIR } = require('./topics/config');
  const outputs = generateAllOutputs();
  const expected = new Set(outputs.allTopicPages.map((p) => p.filename));

  // 与上游 runWrite() 一致：先删掉生成清单之外的 .html（上游生成器换过页面集合）
  for (const name of fs.readdirSync(TOPICS_DIR)) {
    if (name.endsWith('.html') && !expected.has(name)) {
      fs.unlinkSync(path.join(TOPICS_DIR, name));
    }
  }
  let written = 0;
  for (const page of outputs.allTopicPages) {
    const full = path.join(TOPICS_DIR, page.filename);
    if (!fs.existsSync(full) || fs.readFileSync(full, 'utf8') !== page.html) {
      fs.writeFileSync(full, page.html, 'utf8');
      written++;
    }
  }
  const c = outputs.counts;
  console.log(
    `topics：王朝 ${c.dyn} · 故事 ${c.story} · 行程 ${c.journey} · 特稿 ${c.featured} · 人物/遗迹 ${c.person} · 城池 ${c.place}，写入 ${written} 个`
  );

  // sitemap.xml 也由生成器写：它才是唯一权威的 topics URL 清单。
  // 但**不写** index.html / llms.txt —— index.html 会被写回 Google Fonts
  // （第 2 步只是让它「找不到就跳过」，真写盘时仍会把上游的字体 link 加回去）。
  const sm = outputs.extraFiles.find((f) => f.path.endsWith('sitemap.xml'));
  if (sm && (!fs.existsSync(sm.path) || fs.readFileSync(sm.path, 'utf8') !== sm.content)) {
    fs.writeFileSync(sm.path, sm.content, 'utf8');
    console.log(`sitemap：已按生成器重写（${(sm.content.match(/<loc>/g) || []).length} 条）`);
  } else {
    console.log('sitemap：已是最新');
  }
}

// ---------- 4. 补回被生成器删掉的两个本站落地页 ----------
// build-landing-pages.js 同时会把它们补进 sitemap.xml。
{
  execFileSync(NODE, ['scripts/build-landing-pages.js'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

for (const f of ['topics/dynasty-maps.html', 'topics/person-footprints.html']) {
  if (!fs.existsSync(path.join(ROOT, f))) {
    console.error(`✗ 落地页缺失：${f}`);
    process.exit(1);
  }
}

// ---------- 5. 去掉专题页里的上游第三方统计 ----------
// 上游专题页模板（scripts/topics/layout.js）里带 vercount + Cloudflare beacon，
// index.html 那边的同类脚本由 customize.js 删掉，专题页这边一直没人管
// （2026-12-02 才发现：线上 141 个专题页全都在加载这两个境内不可达的统计）。
// 本站的立场是「移除上游第三方统计、改用自建统计」，所以生成后统一清一遍。
// 只删这两行，不做别的改写；幂等。
{
  const topicsDir = path.join(ROOT, 'topics');
  let touched = 0;
  let removed = 0;
  for (const name of fs.readdirSync(topicsDir)) {
    if (!name.endsWith('.html')) continue;
    const full = path.join(topicsDir, name);
    const before = fs.readFileSync(full, 'utf8');
    const after = before
      .split('\n')
      .filter((line) => {
        if (/events\.vercount\.one/.test(line)) {
          removed++;
          return false;
        }
        if (/cloudflareinsights\.com/.test(line)) {
          removed++;
          return false;
        }
        return true;
      })
      .join('\n');
    if (after !== before) {
      fs.writeFileSync(full, after);
      touched++;
    }
  }
  console.log(`统计：专题页清理 ${touched} 个文件、${removed} 行（vercount / Cloudflare beacon）`);
}

const n = fs.readdirSync(path.join(ROOT, 'topics')).filter((f) => f.endsWith('.html')).length;
console.log(`完成：topics/*.html 共 ${n} 个`);
