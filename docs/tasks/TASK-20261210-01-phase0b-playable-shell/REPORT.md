# REPORT｜TASK-20261210-01 · Phase 0B 极简可玩壳执行回执

- **分支**：`feat/phase0b-playable-shell`（基于 `dev` HEAD `7efeed2` 单提交收口，未合并 `dev`/`main`，未 `git push`）
- **提交信息**：`feat(ui): 搭建Phase0B极简可玩壳与双端冒烟`（具体 SHA 见分支 `git log -1`）
- **当前状态**：`pnpm run check`、`pnpm run smoke` 与交互式 Playwright 验收全绿，待制作人终审拍板合入 `dev`

## 0. 1 分钟人话速览

1. **本轮目标**：用 `_seed-minimal` 最小种子包接通 Phase 0B 浏览器可玩闭环（离线舆图 + 暖色手账 + 黑白手机 + 音效）。
2. **能力变化**：现在可以在浏览器里开局选乡、买卖货物、查看迷雾/传闻/已访分级情报、在离线地图上点选城镇动态赶路（支持跳过）、收看诺基亚绿屏手机的新春拜年短信与老友名录、推进到 2005 年底触发五年纪事弹窗，并体验可选载具/置业/私家车/成家育儿支线。
3. **AI 替你暂定的选择**：开局地图默认视口居中框住全部分组城镇并右留抽屉净空；移动端（`390×844`）默认收起底部手账抽屉以保证首屏看清地图；`?dev=1` 保留 `+30天` / `+180天` 快进按钮供验收五年纪事，普通玩家不可见。
4. **代码位置**：独立开发分支 `feat/phase0b-playable-shell`，主仓 `dev` 与 `src/engine/`、`src/types/`、`src/content/` 均零改动。
5. **风险与未测项**：随机 4 趟跑货未偶发弹出路上随机事件弹窗（`EventModal`）；陈师傅好感尚在初级未解锁人情技能（`尚欠火候`）；GitHub Ubuntu / Node 22 云端 CI 尚未推送触发。
6. **现在要你做什么**：在浏览器试玩并核对四张截图后，拍板是否线性合入 `dev`。

## 1. 改动文件清单

### 工程脚手架与入口（6）
- `package.json`、`pnpm-lock.yaml`：接入 `react@19.3.1`、`react-dom@19.3.1`、`maplibre-gl@6.21.0` 及 `@vitejs/plugin-react@5.2.0`、`@types/react@19.3.3`、`@types/react-dom@19.3.0`
- `tsconfig.json`：开启 `DOM`、`DOM.Iterable`、`react-jsx` 与 `types: ["node", "vite/client"]`
- `vite.config.ts`：启用 `@vitejs/plugin-react`，保留 `outDir: 'dist'`、`target: 'es2022'`
- `index.html`：更新标题为 `千禧淘金路 · Millennium Trade Road` 与 `#root` 挂载点（零外部 CDN）
- `src/main.tsx`：挂载 `<App pack={requireScenario('_seed-minimal')} />` 并加载全套本地样式

### 控制器、样式与手账 / 手机 / 图标 UI（15）
- `src/ui/contracts.ts`：`GameController`、`IconId`、`TravelAnimState`、报错/季节/标签/交情格式化与图标映射辅助函数
- `src/ui/useGameController.ts`：封装 `GameEngine`、本地存档恢复与自动保存（`SAVE_STORAGE_KEY`）、单飞防重入 `startTravel`/`skipTravel`、Toast 队列与音效联动
- `src/ui/App.tsx`：主壳装配（舆图、顶栏、市集/载具人生/纪要三页签、黑白手机抽屉、三大弹窗与移动端底抽屉）
- `src/ui/components/TopBar.tsx`：印章标题、日期季节天气、现金/净资产、载重条、未读角标、静音开关、二次确认重置及 `?dev=1` 专属快进
- `src/ui/components/TownLedgerPanel.tsx`：城镇快捷芯片与严格隐私三态（当前城可买卖/休整、已访远程只读行情+出行规划、未访/传闻零数值报价+出行规划）
- `src/ui/components/LifeVehiclePanel.tsx`：载具升维与 100% 可选人生支线（买房全款/按揭、私家车、成家育儿、永久婉拒）
- `src/ui/components/StartModal.tsx`：开局选乡弹窗（`天门` 等 0 命中搜索时仍保持 `开始行程` 可点）
- `src/ui/components/EventModal.tsx`：突发事件 / 故人节点 / 同行偶遇弹窗
- `src/ui/components/ChronicleModal.tsx`：五年纪事总结弹窗（定性故人回望，零交情数值/进度条）
- `src/ui/components/Icons.tsx`：全套 47 个 1.5px 墨线矢量 SVG 图标（含 7 个剧本专属图标，零系统原生 Emoji）
- `src/ui/components/PhoneDrawer.tsx`：诺基亚黑白绿屏手机抽屉（短信 / 通讯录 / 商讯切换、新春贺信双线印章、托人办事与老友借款归还）
- `src/styles/tokens.css`、`src/styles/app.css`、`src/styles/phone.css`：暖宣纸与墨色设计令牌、桌面/移动响应式布局、黑白点阵绿屏样式

### 离线舆图与程序化音效（3）
- `src/map/mapStyle.ts`：100% 离线宣纸底图 `StyleSpecification`（零外部 `tiles`/`sprite`/`glyphs`、`symbol` 层零 `text-field`）
- `src/map/TradeMap.tsx`：配置 `setWorkerUrl` 本地 Worker 资源、中文名牌 Marker、`queryRenderedFeatures`（±18px）+ `map.project`（±22px）双保险拾取、贝塞尔预演与 rAF 赶路动画
- `src/audio/soundEngine.ts`：程序化 WebAudio 合成 12 种轻量音效并持久化静音开关

### 工单文档（2）
- `docs/tasks/TASK-20261210-01-phase0b-playable-shell/BRIEF.md`
- `docs/tasks/TASK-20261210-01-phase0b-playable-shell/REPORT.md`

## 2. 门禁与冒烟实测结果

### 2.1 `pnpm run check`（代码终版实测，退出码 `0`）

```text
$ node scripts/check_repo.mjs && pnpm run lint:content && pnpm test && pnpm run build
✅ check_repo passed: engine=12 files pure | towns-cn=2030 | assets=0 ok (<= 400KB) | no tracked secrets
$ tsx scripts/lint_content.ts
[lint:content] PASS scenario=_seed-minimal errors=0 warnings=0
[lint:content] summary scenarios=1 errors=0 warnings=0
$ vitest run
 ✓ tests/architecture.test.ts (7 tests) 13ms
 ✓ tests/storage.test.ts (15 tests) 37ms
 ✓ tests/engine.test.ts (55 tests) 290ms
 ✓ tests/bot.test.ts (23 tests) 506ms
 ✓ tests/content.test.ts (15 tests) 695ms
 Test Files  5 passed (5)
      Tests  115 passed (115)
$ tsc --noEmit && vite build
✓ 72 modules transformed.
dist/index.html                                  0.43 kB │ gzip:   0.31 kB
dist/assets/maplibre-gl-worker-BIfDCW5g.mjs    524.31 kB
dist/assets/index-D2hVs8JU.css                 125.79 kB │ gzip:  20.00 kB
dist/assets/index-Ct8Iow8o.js                1,496.66 kB │ gzip: 430.32 kB
✓ built in 3.72s
```

### 2.2 `pnpm run smoke`（由独立验收端 `@verifier` 在最终代码后复跑，退出码 `0`）

来自 `.local-evidence/smoke/report.json`：
```json
{
  "url": "http://127.0.0.1:4179/",
  "title": "千禧淘金路 · Millennium Trade Road",
  "autoStartedHometown": false,
  "canvasCount": 1,
  "mobileScrollWidth": 390,
  "mobileInnerWidth": 390,
  "mobileOverflowPx": 0,
  "consoleErrorCount": 0,
  "consoleErrors": [],
  "pageErrorCount": 0,
  "pageErrors": [],
  "failedRequestCount": 0,
  "failedRequests": [],
  "screenshots": {
    "desktop": ".local-evidence/smoke/desktop-main.png",
    "mobile": ".local-evidence/smoke/mobile-main.png"
  }
}
```

### 2.3 交互式 Playwright 走查记录（`@verifier` 于 `1280×720`、`/?dev=1` 实测）

- **开局弹窗**：搜索 `'天门'` 无匹配城镇时，`开始行程` 按钮仍可用；关闭弹窗后 DOM 内无隐藏残留提交按钮。
- **市集与迷雾隐私**：买卖时令鲜果更新现金（`¥600 -> ¥586 -> ¥599`）与载重（`0/30kg -> 6/30kg -> 0/30kg`）；切换至 `白沙镇`（`fog`）未泄露任何 `¥` 数字报价。
- **地图直点与动态赶路**：直接点击画布圆点选中 `陶安县`；前往 `柳桥市` 时出现顶部 `跳过` 浮条并推进当前城镇与日期；`载具人生` 页签「完全可选」说明清晰无遮挡。
- **2005 跨幕纪事与黑白手机**：快进至 2005 年底自动弹出 `第一幕` `ChronicleModal`（`2000–2005`、`4 趟`、`199 公里`、定性故人回望）；手机收件箱显示 6 条消息与 `◆ 新春贺信 ◆` 双线横幅（发件人名称统一为 `商情简报`），点击后未读数由 `6 -> 5`；通讯录零 `trustScore` 数值与进度条；`MTR-2000` 天线圆顶在 `720px` 高视口内完整留白无裁切；全程 0 控制台/页面/网络错误。
- **视觉证据（本地忽略目录 `.local-evidence/smoke/`）**：
  - `.local-evidence/smoke/desktop-main.png`
  - `.local-evidence/smoke/desktop-phone.png`
  - `.local-evidence/smoke/desktop-chronicle.png`
  - `.local-evidence/smoke/mobile-main.png`

## 3. 架构与红线核对

- **只读边界**：`git diff dev -- src/engine/ src/types/ src/content/` 完全为空（0 改动）。
- **零原生 Emoji**：`src/` 全量扫描 Unicode `Extended_Pictographic` 命中 `0`。
- **双重隐私**：`src/ui/`、`src/map/`、`src/audio/` 零 `trustScore` 引用或进度条；`fog` / `rumored` 城镇只读 `getTownCoarseIntel`，零数字报价泄露。
- **全离线舆图与双保险拾取**：`index.html`、`src/map/`、`src/styles/` 零远程 `http(s)://` 字体/瓦片/图标请求；`TradeMap.tsx` 同时实现 `queryRenderedFeatures`（±18px）与 `map.project`（±22px）像素距离兜底拾取。

## 4. 未验项与后续

- **未验（本轮随机触发未命中）**：`EventModal`（4 趟随机未抽中道路事件）与 NPC 人情技能实际触发（当前交情 `尚欠火候`）；将在 Phase 1 扩大事件池或专项单测中继续覆盖。
- **未验（云端环境）**：GitHub Actions Ubuntu / Node 22 CI 待分支合入并推送后复核。
- **未验（交互与感官）**：WebAudio 真实扬声器出声未人工耳听（无头 0 报错）；移动端底栏展开态未单独留图。

## 5. 主控终审与合入记录（2026-12-09）

- **合入方式**：经制作人拍板后，将 `feat/phase0b-playable-shell`（`936e89f`，25 文件 `+10554/-8`）**线性快进（`--ff-only`）合入本地 `dev`**（无 merge commit，暂未推送 `origin/dev`）。
- **模型调度备忘**：`phone-icons` 初始使用 `Claude Opus 5.5 (Medium)` 产出 `Icons.tsx`、`PhoneDrawer.tsx`、`phone.css` 并完成首轮 `useMemo` 修复；第 3 轮修改 1 行天线顶距 CSS 时触发第三方 `RESOURCE_EXHAUSTED (429)`，已热切至 `Gemini 4 Hydrogen (High)` 无损收尾。
- **同步更新**：已在 `docs/architecture/ART_BIBLE.md`、`AGENTS.md`、`docs/workflow/04-游戏技术基线与踩坑清单.md` 登记双通道生图（Antigravity 内置 `image-generator` / Nano Banana 3 + Amux `gpt-image-2.6`）、Opus 5.5 额度边界与 Phase 0B MapLibre/状态变更踩坑，并同步更新 `docs/PROGRESS.md`、`docs/tasks/00-QUEUE.md` 与 `docs/ledger.html`。
