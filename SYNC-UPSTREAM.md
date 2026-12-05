# 跟随上游更新的操作手册（map.xhja.cn）

> 上游：<https://github.com/DeanChensj/jiangshan-map>（作者 DeanChensj，GPL-3.0）
> 本站：<https://map.xhja.cn/>，仓库 <https://github.com/xhjxhjcn/jiangshan-map>

## 一、结论先说

**能同步，但冲突数量随上游策略变化，别指望「零冲突」。**

我们的改动和上游的改动大体错开：

| 谁 | 主要动哪些文件 |
| --- | --- |
| 上游 | `data/atlas/**`（疆域几何）、`data/sources/**`、`js/*.js`（数据与渲染）、`scripts/tests/**`、`scripts/topics/**`（生成器） |
| 我们 | `index.html`（域名/字体/统计）、`topics/*.html` + `sitemap.xml`（生成并入库）、`llms.txt`、`esa.jsonc`、新增落地页、新增脚本 |

真正重叠的是 `index.html`、`js/app.js`、`sitemap.xml`、`llms.txt`，以及**整个 `topics/`**。

冲突形态会变，这点要特别记住：

- 2026-11-15：上游 3 个提交、18 个文件，`git merge` **零冲突**
- 2026-11-21：上游 50 提交 / 277 文件，**43 个冲突**
- 2026-12-02：上游 147 提交 / 451 文件，**138 个冲突**，其中 128 个是 `topics/*.html` 的
  **modify/delete**（上游 #504 起不再把生成的专题页提交进仓库，改为部署时构建）

所以「冲突一律取上游」这句话**已经不能照搬**：非 topics 取上游，topics 必须取我们这边
（否则页面被删光）。详见第二节。

## 二、标准流程

> **2026-12-02 同步（147 提交 / 451 文件）后的现行版流程。**
> ⚠ 这一版和以前最大的不同：上游 #504 把 `topics/*.html` 从仓库删掉、写进 `.gitignore`，
> 改成「部署时构建」。本站在 ESA 是**纯静态、无构建步骤**，所以这些页面必须由我们
> 本地生成并提交。合并时它们的冲突形态从「双方都改」变成「上游删除 / 我们修改」
> （modify-delete），处理方式随之改变 —— 见下面第 2 步。

```bash
cd <工作区>/map.xhja.cn

# 0. 先备份（大更新必做）
git tag "backup-before-sync-$(date +%Y%m%d-%H%M%S)"
cp -a ./ "/<工作区>/_backup/map-$(date +%Y%m%d-%H%M%S)/" && rm -rf "/<工作区>/_backup/map-*/\.git"

# 1. 拉取上游，先看清楚
git fetch upstream main                    # fetch 失败就停，"落后 0" 是假象
git rev-list --count HEAD..upstream/main   # 为 0 = 没更新，直接汇报，到此为止
git log --oneline HEAD..upstream/main
git diff --stat HEAD..upstream/main

# 2. 合并（有冲突是正常的）
git merge --no-commit --no-ff upstream/main
```

**冲突处理原则：非 topics 取上游版；topics 取我们这边，然后整体重建。**

```bash
# (a) 非 topics 的冲突（index.html / js/app.js / sitemap.xml / llms.txt /
#     README*.md / scripts/tests/* …）一律取上游版
for f in $(git diff --name-only --diff-filter=U | grep -v '^topics/'); do
  git checkout --theirs -- "$f" && git add "$f"
done

# (b) topics/*.html 全部是 modify/delete（上游删了，我们改过）
#     必须取「我们这边」保留文件，再交给生成器整体重建。
#     ⚠ 以前这里是 --theirs，现在反了：取 theirs 会把页面删掉。
for f in $(git diff --name-only --diff-filter=U | grep '^topics/'); do
  git checkout --ours -- "$f" && git add "$f"
done
```

然后**按顺序**重跑定制脚本（全部幂等，可重复执行）：

```bash
node scripts/customize.js              # 域名替换、字体自托管、去上游统计（跳过 workers/、登记反镜像守卫白名单）
node scripts/attribution.js            # 星标指向原作者 + 「更多」菜单标注原作者
node scripts/inject-stats.js           # 注入 xhja.cn 访客统计（load 后异步）
node scripts/seo-patch.js              # 首页 title/keywords + 隐藏目录总览区块
node scripts/llms-patch.js             # llms.txt：仓库指本站、落地页入口、两条 AI 问答
node scripts/patch-test-assertions.js  # 重打测试里认可本站定制的断言
node scripts/build-topic-pages.js      # 重建 topics/*.html + 两个落地页 + sitemap（**不能省**）
node scripts/sync_version.js           # 重算缓存串（不能省！见第三节）
```

验证（两个都必须过）：

```bash
node scripts/verify-localization.js          # 29 项定制检查，必须 29/29
node scripts/validate_atlas.js --suite=core,trace,cartography,ui   # 全功能测试，必须全绿
node scripts/build_seo_topics.js --check     # CI 同款：生成物与 sitemap/llms/index 一致
```

通过后提交推送：

```bash
git add -A
git commit -m "merge: 同步上游 <描述>"
git push origin main
```

ESA 会自动构建（约 50 秒）。**偶尔 webhook 会丢**，2 分钟没动静就手动触发。
工具在仓库外（不入库、不写密钥）：`<工作区>/_esa/aliyun.py`

```bash
# 凭据用环境变量给，不要写进任何文件
export ALIYUN_AK_ID=...   ALIYUN_AK_SECRET=...
python3 <工作区>/_esa/aliyun.py build --routine map-xhja-cn --branch main   # 触发
python3 <工作区>/_esa/aliyun.py poll  --routine map-xhja-cn --timeout 600  # 轮询到 succeed
```

⚠ 两个 RPC 签名坑（都实测踩过）：
1. **HMAC 的 key 必须是 `Secret + "&"`**，末尾的 `&` 漏了会一直 `SignatureDoesNotMatch`。
2. **StringToSign 的第一段必须是与实际请求一致的 HTTP 方法**。写死 `GET` 却发 `POST`
   同样 `SignatureDoesNotMatch` —— 服务端返回里会给出它算的 string-to-sign，
   第一段就是 `POST`，照着对最快定位。
3. `GetRoutineBuild` 必须带 `RoutineBuildId`（触发时返回），否则 400 `MissingRoutineBuildId`。

## 二·五、这套脚本是怎么来的（别删）

| 脚本 | 为什么必须有 |
| --- | --- |
| `customize.js` | 域名替换、字体自托管、去 Google Fonts/vercount/beacon/atlas_track。**2026-11-21 起用逐行删除字体 link**，不再依赖注释块结构（上游改过两次写法）。**2026-12-02 起整目录跳过 `workers/`**。**2026-12-05 起把 `map.xhja.cn` 登记进反镜像守卫的 `OFFICIAL_HOSTS`**——不加则本站会被判成第三方镜像站并挂不可关闭的「请去 deanchen.me」横幅 |
| `attribution.js` | **星标按钮指向原作者仓库**（`DeanChensj/jiangshan-map`）并统一文案、「更多」菜单标注原作者与 GPL-3.0。⚠ 2026-12-05 前这里写的是「星标指向本仓库」，与专题页页脚（上游生成器写死原作者）不一致，已按用户要求改正 |
| `inject-stats.js` | 访客统计是上游没有的，取上游版 index.html 后必丢。用 load 后异步注入，避开上游「不得有外部 defer script」的断言 |
| `seo-patch.js` | 首页 title/keywords 与隐藏目录总览区块，同上 |
| `llms-patch.js` | llms.txt 的仓库指向、IndexNow Key、两个落地页入口、两条中文 AI 问答。**2026-11-21 同步时这 6 项静默丢失**，因为没有脚本、也没有检查项 |
| `patch-test-assertions.js` | 上游把字体/beacon/atlas_track/boot-script 顺序写死成断言，取上游版测试文件后必被覆盖 |
| `build-landing-pages.js` | 王朝地图 / 历史人物足迹两个落地页，上游没有 |
| `build-topic-pages.js` | **2026-12-02 新增。** 上游不再提交 `topics/*.html`，本站无构建步骤，必须本地生成后入库。顺带：打三颗生成器补丁、补回两个落地页、清专题页里的上游统计 |

⚠ **新增任何「上游没有的改动」时，必须同时写成幂等脚本放进这个清单**，
否则下次同步一定丢。2026-11-18 就因为 SEO 改动是手工做的，同步后丢了 6 项；
2026-11-15 补的 llms.txt 定制没写脚本，11-21 同步就丢了，直到 12-02 才发现。

## 三、最容易踩的坑：缓存串不会自动更新

`index.html` 里的 `js/app.js?v=xxxx` 和 `data-v-snapshots="xxxx"` 是**内容哈希**，
用于让浏览器在文件更新后重新下载。上游每次改 `js/*.js` 都会同步更新自己的这些串。

**但合并时如果这些行没有冲突，git 会保留我们这边的旧值**，于是：

- 上游改了 `js/app.js`，但 `?v=` 还是旧的
- 老访客浏览器命中缓存，**上游的修复永远看不到**

本次实测就是这样：合并后 `js/app.js` 仍是 `2f6ab144`，而上游是 `6d92f67a`。
跑 `node scripts/sync_version.js` 后按实际内容重算为 `53711c9e`
（我们的 `app.js` 含本地化改动，所以与上游哈希不同，这是正常的）。

> 判断依据：`verify-localization.js` 不检查版本串新旧，所以**它全绿也不代表缓存串是对的**。
> 记住合并后无条件跑一次 `sync_version.js`。

## 四、上游重新生成 topics / sitemap 时

> **2026-12-02 起，上游已经不在仓库里放 `topics/*.html` 了**（#504 改成部署时构建），
> 并把 `/topics/*.html` 写进了 `.gitignore`。本站是纯静态、无构建步骤，所以：
>
> - `.gitignore` 里这条规则必须去掉（`build-topic-pages.js` 第 1 步自动做）
> - 页面必须本地生成并提交（第 3 步）
> - 上游生成器每次运行都会**删掉**它清单外的 `topics/*.html`，我们那两个落地页每次
>   都会被删，所以生成后必须立刻补回（第 4 步）
>
> ⚠ 不要直接跑 `node scripts/build_seo_topics.js`（不带 `--html-only`）：它会把
> `index.html` 里的 Google Fonts `<link>` 写回去、把域名写回 `deanchen.me`。
> 而且它的 `generateAllOutputs()` 在**生成阶段**就会断言「首页必须有两个 Google Fonts
> link」，字体自托管后直接抛错 —— 所以 `build-topic-pages.js` 给生成器打了补丁让它跳过。

判断定制有没有丢：

```bash
node scripts/verify-localization.js                     # 29 项，任一 LOST 都要回去查哪步没跑
grep -rl "vercount\|cloudflareinsights" topics/*.html   # 应为空
```

修复一律是重跑 `node scripts/build-topic-pages.js`（幂等）。

## 五、出现冲突怎么办

### index.html 冲突
大概率是「我们删了 Google Fonts / 统计脚本，上游改了附近的行」。
实际做法还是「取上游版 + 重跑脚本」（`customize.js` / `seo-patch.js` / `inject-stats.js`），
处理完跑 `node scripts/verify-localization.js`，它会精确告诉你哪一项丢了。

### js/app.js 冲突
我们只改了 3 处（星标文案、`baseSiteUrl`、署名副标题），上游改的是数据逻辑。
取上游版再跑 `attribution.js` 即可（它会把星标文案统一回原作者仓库）。

⚠ 2026-12-05 起 `customize.js` 不再把 `github.com/DeanChensj/jiangshan-map` 替换成本站仓库。
若哪天需要放本站仓库入口，单独加一处并写清标注，别再做全局替换——那样会连星标和署名一起改掉。

### 数据文件冲突（data/atlas/**）
**一律取上游**。这些是古地图几何数据，我们没有也不该有自己的修改：

```bash
git checkout --theirs data/atlas/
git add data/atlas/
```

### topics/*.html 冲突
**取「我们这边」（`--ours`）**，然后交给 `build-topic-pages.js` 整体重建。
不要逐块手工解：上游一次重生成上百个文件，手工解必然漏。

### workers/ 冲突
**一律取上游，不要做域名替换**。`workers/` 是上游自己部署在 Cloudflare 上的 Worker
（feedback / stats），本站不部署也不调用（前端 `js/atlas_feedback.js` 里写的是
`feedback.deanchen.me`）。`customize.js` 已整目录跳过它。

2026-12-02 踩过：域名替换把 `workers/feedback/test.js` 里的
`Referer: 'https://map.xhja.cn/?year=741'` 改成了本站地址，而 Worker 的
允许来源清单里只有 `deanchen.me`，上游 12-01 新加的 CI 断言（期望 201）直接变 403 失败。

### 域名白名单类代码（OFFICIAL_HOSTS / ALLOWED_ORIGINS / 官网地址）
**先看本站域名在不在里面，再决定取哪边。**

上游会写「只有 deanchen.me 才是官方站」这类守卫（2026-12-04 的 #629 反镜像守卫就是），
白名单里不会有我们。照原样保留的结果是：本站被自己的页面判定为第三方镜像。

处理：`customize.js` 把本站域名补进白名单，并把文案里的上游地址改回本站。
检查：`verify-localization.js` 的「反镜像守卫放行本站域名」项（行为级，真的跑一遍守卫）。
详见下节 2026-12-05 实证。

## 六、历次同步的实证

### 2026-12-05（54 提交 / 511 文件 / +315,478 行）
- 上游 54 提交，重点是两件事：
  - **疆界限界大精校**：战国/秦汉/三国/西晋/东晋十六国/南北朝/隋/唐（含中晚唐藩镇）/
    五代/北宋/南宋/元/明/清，几乎每一朝的政区与割据政权边界都重对过一遍（约 25 个 fix 提交）
  - **人物志收尾**：batch 3/4a/4b 补齐全部 77 位专著人物 + 剩余 43 篇传记；
    新增 14 位 Tier 1 人物；新增 3 条精选行程（杜甫、霍去病、徐霞客）
- 其他：z=7 地形晕渲瓦片（139 块）、君主在位年表（王朝 + 割据政权侧栏）、
  桌面端地图批注工具（画笔/标记/文字，懒加载）、清明上河图/传国玉玺/徐霞客入搜索、
  6 条科技文化里程碑 + 6 处地标事件
- 冲突 **只有 4 个**（index.html / js/quiz_poster.js / llms.txt / sitemap.xml）。
  topics 这次是「上游删、我们新增」的形态，git 自动保留我们的文件，没产生冲突。
- 合并后：`verify-localization.js` **29/29**、`validate_atlas.js` **五套件全绿**（108 秒）、
  `build_seo_topics.js --check` 通过、上游 CI 的 audit 系列全过
- **本次最大的坑：上游 #629 新增反镜像守卫，会把本站自己判成「第三方镜像站」**
  - 守卫逻辑：不在 `OFFICIAL_HOSTS` 白名单里的域名 → 页面顶部挂**不可关闭**的横幅，
    文案是「第三方部署或镜像站点 · 唯一免费官方站：deanchen.me/jiangshan-map」
  - 白名单里只有 `deanchen.me` / `www.deanchen.me` / `localhost` / `127.0.0.1` / `file:`，
    **没有 map.xhja.cn** → 照原样上线，每个访客都会被告知「你在镜像站上，请去 deanchen.me」
  - 修法：`customize.js` 把 `map.xhja.cn` / `www.map.xhja.cn` 登记进 `OFFICIAL_HOSTS`，
    并把横幅文案里的上游地址改回本站。上游的「小程序硬拦截 / 跨域 iframe 硬拦截 /
    `?embed=1` 放行」逻辑全部原样保留
  - 检查项：`verify-localization.js` 新增**行为级**断言——真的把守卫脚本 `vm.runInNewContext`
    跑起来，断言 `detectWrapperContext({hostname:'map.xhja.cn'})` 返回 `null`、
    镜像站返回 `{kind:'mirror'}`、且 `OFFICIAL_ORIGIN` 是本站。已做反向验证
    （摘掉白名单后该项确实变 LOST）。
  - ⚠ 这类「上游给自家域名设的守卫」以后还会出现，凡是看到 `OFFICIAL_HOSTS` /
    `ALLOWED_ORIGINS` / 官网地址白名单，都要先确认本站域名在不在里面。

### 2026-12-02（147 提交 / 451 文件 / +110,634 行）
- 上游 147 提交：49 feat、65 fix、11 data、7 perf，其余 chore/refactor/docs/style
- 主要内容：38 位人物志 + 两批人物传记；新专题 7 条（靖难、太平天国、刘裕等）；
  唐/宋/明/清多处疆界与政区精校；时间轴缩放（滚轮/长按/双指）重构；
  新增「关于与指南」中英页；答题分享海报；反馈 Worker 后台
- 冲突 138 个：128 个 topics（modify/delete）+ 10 个普通冲突
- 合并后跑完整套脚本：`verify-localization.js` **28/28**、
  `validate_atlas.js` 四套件**全绿**（48 秒）、`build_seo_topics.js --check` 通过、
  上游 CI 的 audit 系列（topology / prefectures / sources / topics / layout / perf）全过
- **本次新踩的 5 个坑**（都已修进脚本）：
  1. 上游 #504 删掉 `topics/*.html` 并写进 `.gitignore` → 新建 `build-topic-pages.js`
  2. 生成器硬断言首页有 Google Fonts link → 打补丁「找不到就跳过」
  3. 生成器 sitemap 去重正则写死上游域名（`customize.js` 是字面量替换，匹配不到带反斜杠
     转义的写法）→ 每跑一次就重复追加全部 topics URL，核心测试的幂等断言失败 → 改成域名无关
  4. 上游断言「boot script 必须在 atlas_track.js 之前」，站点不加载该文件、
     `indexOf` 返回 -1 → `patch-test-assertions.js` 新增第 4 处补丁
  5. 专题页模板自带上游 vercount + Cloudflare beacon：线上 141 个专题页一直在加载境内
     不可达的统计，此前无人发现 → `build-topic-pages.js` 生成后统一清除

### 2026-11-21（50 提交 / 277 文件）
- 上游 50 提交：新增 65 个人物专题 + 22 个城市专题 + 139 人物目录、topics 生成器模块化、
  GFW Resilience（字体/统计改 data- 属性延迟加载）、大量史料考据修正
- 冲突 43 个，全部取上游版后重跑脚本
- 踩坑：自定义字体 link 漏删（上游改成 `data-font-href`）、外链 `defer` 断言
- **遗留问题**：llms.txt 的 6 项定制在这个版本里静默丢失（当时没脚本、也没检查项），
  2026-12-02 才发现并补成 `llms-patch.js`

### 2026-11-15（3 提交 / 18 文件）
- 上游 3 个提交：`#402` 三国地名史料、`#406` 中文标签分隔点、`#407` 唐代西突厥
- `git merge` 零冲突；`verify-localization.js` 25/25（当时是 25 项）
- 发现并修复缓存串未更新的问题（`sync_version.js`）

## 七、能不能全自动

可以做一个 GitHub Actions 定时任务：每天 `fetch upstream` → 尝试 merge → 跑验证
→ 全绿就推送、有冲突就开 issue 提醒。**但我不建议现在就上**，理由：

1. 合并是**语义判断**，不是机械操作。比如上游重生成 `topics/` 会把域名写回，
   自动合并会静默把站点改坏（页面还能开，只是 canonical 全指错了）。
   2026-12-02 这次还证明：连「冲突该取 theirs 还是 ours」都会随上游策略变（#504 之后反过来）。
2. 站点是你的门面，宁可不更新，也不要自动推一版坏的上去。

如果你想省事，更稳妥的半自动方案是：定时任务**只做检测**——发现上游有新提交就在
dash 看板或 Bark 上提醒你，合并仍由我们手动执行。需要的话我可以加上。
