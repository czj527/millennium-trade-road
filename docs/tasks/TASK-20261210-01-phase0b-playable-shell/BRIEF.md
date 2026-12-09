# BRIEF｜TASK-20261210-01 · Phase 0B 极简可玩壳（舆图 + 暖色手账 + 黑白手机 + 音效）

- **分配分支**：`feat/phase0b-playable-shell`（基于 `dev` HEAD `7efeed2` 切出；**严禁合并 `dev`/`main`，严禁 `git push`**）
- **关联规范**：`docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md`（第六节 Phase 0B）｜`docs/architecture/ART_BIBLE.md`｜`docs/workflow/04-游戏技术基线与踩坑清单.md`｜**规则正本**：`AGENTS.md @ v2.1`
- **任务级别**：M（Phase 0 拆单 B：接通 `_seed-minimal` 的 React + MapLibre + WebAudio 可玩闭环，**不改** `src/engine/`、`src/types/`、`src/content/`）

---

## 1. 目标（做完后可观察 / 可验证的交付）

1. **前端工程脚手架**：接入 `react`、`react-dom`、`maplibre-gl`、`@vitejs/plugin-react`、`@types/react`、`@types/react-dom`；更新 `tsconfig.json`（DOM + `react-jsx`）、`vite.config.ts`、`index.html`（零远程 CDN 字体/CSS）。
2. **UI 契约与控制器（`src/ui/contracts.ts`、`src/ui/useGameController.ts`）**：封装 `GameEngine`、本地存档恢复/自动保存（`SAVE_STORAGE_KEY`）、双态赶路动画（含 `skipTravel` 单飞收口与 `prefers-reduced-motion` 适配）、Toast 队列与全链路音效触发。
3. **100% 离线 MapLibre 舆图（`src/map/mapStyle.ts`、`src/map/TradeMap.tsx`）**：暖色宣纸底图（零外部 `tiles`/`sprite`/`glyphs`、`symbol` 层零 `text-field`）、HTML Marker 中文城名牌、迷雾/传闻/已访视觉分层、贝塞尔预演航线与赶路动画，并严格实现 `queryRenderedFeatures`（±18px）+ `map.project` 像素距离（±22px）双保险拾取。
4. **暖色手账主视觉与核心弹层（`src/styles/tokens.css`、`src/styles/app.css`、`src/main.tsx`、`src/ui/App.tsx`、`TopBar`、`TownLedgerPanel`、`LifeVehiclePanel`、`StartModal`、`EventModal`、`ChronicleModal`）**：
   - `fog` / `rumored` 城镇严禁泄露精确报价或数字库存；
   - NPC 严禁透出 `trustScore` 数值或进度条；
   - `lifeTracks` 保持 100% 可选并允许永久婉拒；
   - 桌面 `1280×720` 与移动 `390×844` 均零横向溢出（`mobileOverflowPx <= 1`），`?dev=1` 提供快速推进入口以验收 2005 跨幕纪事。
5. **统一 1.5px 墨线矢量图标与诺基亚黑白手机（`src/ui/components/Icons.tsx`、`PhoneDrawer.tsx`、`src/styles/phone.css`）**：零系统原生 Emoji；覆盖全部 `IconId`；手机抽屉支持短信 / 通讯录（人情牌 + 老友借款归还）/ 商讯切换。
6. **程序化 WebAudio 音效（`src/audio/soundEngine.ts`）**：覆盖买卖、翻纸、启程/到站、短信、拜年、事件、升级、纪事、报错与点击音效，持久化静音状态。

---

## 2. 写域白名单与只读禁区

### 允许新建 / 修改的文件
- 根配置与入口：`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`tsconfig.json`、`vite.config.ts`、`index.html`、`src/main.tsx`
- UI / 样式 / 地图 / 音效：`src/styles/{tokens,app,phone}.css`、`src/ui/{contracts,useGameController,App}.ts(x)`、`src/ui/components/{Icons,TopBar,TownLedgerPanel,LifeVehiclePanel,PhoneDrawer,StartModal,EventModal,ChronicleModal}.tsx`、`src/map/{mapStyle,TradeMap}.{ts,tsx}`、`src/audio/soundEngine.ts`
- 任务工单与回执：`docs/tasks/TASK-20261210-01-phase0b-playable-shell/{BRIEF,REPORT}.md`

### 严禁修改（只读禁区）
- `src/engine/**`、`src/types/**`、`src/content/**`
- `scripts/**`、`.github/**`、`.githooks/**`、`public/**`

---

## 3. 交卷硬门禁

1. `pnpm run check`（`check_repo` → `lint:content` → `vitest run` → `tsc --noEmit` → `vite build`）退出码 `0`。
2. `pnpm run smoke`（Playwright 桌面 `1280×720` + 移动 `390×844`）`consoleErrorCount === 0`、`pageErrorCount === 0`、`failedRequestCount === 0`、`mobileOverflowPx <= 1`、`canvasCount >= 1`，并附桌面/手机/手机抽屉/纪事截图路径。
