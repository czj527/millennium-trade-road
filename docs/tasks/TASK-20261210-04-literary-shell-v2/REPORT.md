# REPORT｜TASK-20261210-04：主界面「胶片交通图志 v2.0」重塑与文学叙事容器（Step 4）

- **执行端**：Antigravity（主控）｜**分支**：`feat/literary-shell-v2`（基于 `feat/dev-studio-workbench @ 75cc59c` 切出；**未合入 `dev`/`main`，未推送**）
- **状态**：代码、资产压缩、双端冒烟与视觉审图均已完成，看板归入 **`待你验收`**（严禁提前标 `已验收`）。

---

## 0. 一分钟人话速览

1. **本轮目标**：按制作人选定的「`01` 柔和水彩图志」将主界面从旧宣纸手账重塑为当代纸质公路交通图册，并补齐带氛围画幅与素底半身像的文学对话舞台。
2. **能力变化**：主界面、地图底图与所有弹窗现在都会随 `2000–2020` 年份平滑显影换色；主要人物/同行事件自动进入宽幅文学舞台，普通路遇保持轻量卡片；打开《五年纪事》自动叠加 2000 暖青「回忆回暖」；顶栏与开屏统一更新为《千禧之梦（暂定）》。仍不含正式 2000 切片剧本与 2,030 城风物正文（留下一阶段）。
3. **AI 替你暂定的选择**：滤镜默认压纹采用推荐项 `atlas`（轻棉纸，导演台随时可切）；右侧手账抽屉采用推荐项收拢至 `360px`（`960–1140px` 视口收至 `336px`）；种子包 NPC 肖像槽位暂未填独立路径时，由表现层 `visualAssets.ts` 占位展示柔和水彩半身像 `merchant-2000.webp`，不改 `src/types/` 契约。
4. **代码位置**：特性分支 `feat/literary-shell-v2`；`dev` / `main` 均未触碰，`src/engine/**` 与 `src/types/**` 零 diff。
5. **风险与未测项**：种子包暂无多页长对白，当前文学舞台仅在单页自然分段下验证；WebAudio 听感、Firefox/Safari 顶层 `<dialog>` 退场降级、远端 GitHub CI 与自然游玩手感的真实体感均**未验**。
6. **现在要你做什么**：跑 `pnpm run dev` 实玩 2–3 分钟（或在 `/?dev=1` 导演台里试切 2000/2018、弹出「故人照面」与「预演纪事」），确认是否满意，并决定后续何时线性快进合入 `dev` 及开建 `SLICE-2000`。

---

## 1. 改动清单（严格在 BRIEF 白名单内）

- **柔和水彩入库资产（`public/assets/`，4 张 WebP 均远低于 400 KB 红线）**：
  - `public/assets/scenes/era-2000-dusk.webp`（`1280×720`, `146.7 KB`）
  - `public/assets/scenes/era-2008-summer.webp`（`1280×720`, `197.4 KB`）
  - `public/assets/scenes/era-2018-rain.webp`（`1280×720`, `130.8 KB`）
  - `public/assets/portraits/merchant-2000.webp`（`480×640`, `35.2 KB`）
- **图志色板与显影滤镜（`src/styles/**`）**：
  - `src/styles/eraFilters.ts`：新增 `EraPalette`、`computeEraPalette(year, { memoryWarmth })` 与 `eraThemeToCssVars()`，将 2000–2020 四幕色板线性插值与原有 `--era-*` 压纹滤镜打通。
  - `src/styles/tokens.css`：切换至温灰棉纸炭墨色板（正文对比度 ≥ 4.7:1）、收拢右侧抽屉 `--mtr-drawer-width: 360px`、按 `modern-web-guidance` 移除全局 `0.01ms !important` 动效清零并补齐原生 `<dialog>` 顶层显影与 `@media (forced-colors: active)` 高对比度兜底。
  - `src/styles/era-filters.css`：新增 `.mtr-memory-warmth-frame` 回忆回暖暖边柔光层。
  - `src/styles/app.css`：清除 18 处旧暖黄宣纸硬编码；重塑顶栏与抽屉细线层次；实现开屏题图 `.mtr-start-hero`、宽幅文学对话舞台 `.mtr-dialog--stage`（桌面双栏 / 移动单栏叠排）、回忆回暖纪事横幅 `.mtr-chronicle-banner` 与 `@starting-style` + `transition-behavior: allow-discrete` 顶层显影过渡；修复首轮审图发现的印章衬底对比度与 `.mtr-notices` 避让偏移。
- **纸质公路交通图册底图（`src/map/**`）**：
  - `src/map/mapStyle.ts`：升级为 `createOfflineRoadAtlasStyle`（保留 `createOfflineParchmentStyle` 兼容别名）与 `applyAtlasEraPalette()`，新增浅纸描边国道线 + 炭白相间铁路干线、分级城镇圈标，并实时响应年份与回忆回暖插值。
  - `src/map/TradeMap.tsx`：接入 `eraYear` / `memoryWarmth` 联动、清理全部旧暖黄内联色值、同步右侧 `fitBounds` 留白至 `396px`、升级左上角「公路图志 · 年份」角标与图例。
- **主界面组件与文学舞台（`src/ui/**`）**：
  - `src/ui/visualAssets.ts`（新增）：纯表现层时代画幅与人物肖像路径解析。
  - `src/ui/components/TopBar.tsx`：顶栏更名 `千禧之梦` + `暂定` 副签、印章改为「梦」。
  - `src/ui/components/StartModal.tsx`：顶部叠加 16:9 柔和水彩题图带，标题切为 `千禧之梦（暂定）`。
  - `src/ui/components/EventModal.tsx`：重构为**双形态容器**（普通路遇走轻量札记卡；主要 NPC / 同行偶遇自动进入宽幅「文学对话舞台」，含 16:9 氛围画幅、3:4 素底水彩半身像、宋体自然分段对白、零数值隐私红线与向后兼容 `/studio.html` 预演）。
  - `src/ui/components/ChronicleModal.tsx`：接入 `memoryWarmth: true` 回忆回暖显影、顶部年代画幅带与故人回望水彩小半身像（零数值条）。
  - `src/ui/components/LifeVehiclePanel.tsx`：内联 CSS 全量迁移至新图志 CSS 变量，清零旧宣纸残留。
  - `src/ui/App.tsx`：接入 `eraThemeToCssVars` 并向地图、事件舞台与纪事弹窗透传年份、城名、日期与压纹预设。
- **种子包标题同步（BRIEF 明确允许）**：
  - `src/content/scenarios/_seed-minimal/index.ts`：`titleZh` 同步为 `千禧之梦（暂定） · 最小种子包`（经济与规则零改动）。

---

## 2. 门禁与实测结果（全部为最后一次代码编辑后实跑）

| 检查项 | 命令 | 结果 |
| --- | --- | --- |
| 仓库纯度与资产门禁 | `node scripts/check_repo.mjs`（含于 `pnpm run check`） | **PASS**：`engine=12 files pure \| towns-cn=2030 \| assets=4 ok (<= 400KB) \| no tracked secrets` |
| 内容 Linter | `pnpm run lint:content`（含于 `pnpm run check`） | **PASS**：`_seed-minimal errors=0 warnings=0` |
| 自动化单测与 Bot | `pnpm test`（含于 `pnpm run check`） | **PASS**：`6 passed (6)` / **`129 passed (129)`** |
| 类型检查与生产构建 | `tsc --noEmit && vite build`（含于 `pnpm run check`） | **PASS**：0 error，`78 modules transformed`，`dist/studio.html` 存在性 `False` |
| 官方双端无头冒烟 | `pnpm run smoke` | **PASS**（exit `0`）：`title: "千禧之梦（暂定）"`、`canvasCount: 1`、`mobileOverflowPx: 0`、`0` 报错 |
| Step 4 全场景实机核验 | Edge Headless Playwright（`verify_step4_visuals.mjs`） | **PASS**（exit `0`）：开屏图 `1280×720`、文学舞台图 `1280` + 肖像 `480`、`leaksTrust: false`、纪事 `memoryWarmth: "true"` + 横幅 `1280`、移动舞台 `docOverflow: 0 / dlgOverflow: 0`、`0` console/page/network 报错 |
| 保护目录零 diff | `git diff --name-only feat/dev-studio-workbench -- src/engine src/types` | **PASS**：空（零改动） |
| 人工逐张审图 | `read_file` 复核 9 张截图（修前 + 修后复查） | **PASS**：首轮揪出印章衬底、提示卡重叠与底栏空白 3 处瑕疵，修复复跑后全部清零 |

**未验项**：
- 人工耳听 WebAudio 12 枚合成音效；
- Firefox / Safari 浏览器下 `<dialog>` 顶层退场动画与 `closedby` 降级实测；
- 远端 GitHub Actions CI（当前未推送）；
- 人类真实 3–5 分钟自由游玩手感。

---

## 3. 待拍板事项（BLOCKERS）

无阻塞本单验收的工程缺陷。仅两项留待你验收时顺手确认：
1. 当前柔和水彩 + `atlas` 轻棉纸的整体色彩饱和度、地图线宽与文字留白是否顺眼（如需加强颗粒或切 `film_grit` / `06` 孔版画均可单调 CSS / 替换 `public/assets/`）；
2. `feat/dev-studio-workbench` + `feat/literary-shell-v2` 验收满意后，由你确认线性快进合入 `dev` 及推送时机，以及下一步是否直接进入 `SLICE-2000` 正式剧本包实施。
