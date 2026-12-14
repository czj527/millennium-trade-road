# BRIEF｜TASK-20261210-04：主界面「胶片交通图志 v2.0」重塑与文学叙事容器（Step 4）

> **状态**：`已完成开发与自动门禁，待制作人实玩验收（分支 feat/literary-shell-v2，未合入 dev）`
> **任务分级**：`M`（纯表现层 + 样式/组件升级，不改引擎数学与存档结构）
> **实际分支**：`feat/literary-shell-v2`（基于 `feat/dev-studio-workbench @ 75cc59c` 线性切出，未合入 `dev`/`main`，未推送）
> **预计执行分工**：Gemini 4 Neon 定视觉 Token 与文学对话容器骨架；Gemini 4 Hydrogen 负责 MapLibre 地图样式接线、旧面板迁色与 Playwright 冒烟复核。**禁止 DeepSeek 改动 UI 审美或玩家可见文案。**

---

## 一、开工前 5 行人话版（等待制作人今晚勾选）

1. **做完多什么**：主游戏从旧版暖黄羊皮纸「千禧淘金路」正式换成《千禧之梦》定调的**当代纸质公路交通图册界面**，并新增专门的**文学对话舞台容器**（上方 16:9 氛围画幅、人物素底半身像、宋体留白对白、翻页/选项呼吸感与回忆回暖边缘）。
2. **联动能力**：全局接入 Step 3 已完成的 `eraFilters.ts` 年份线性插值滤镜（随游戏年份 `2000→2020` 平滑切换色调与颗粒，打开《五年纪事》与旧信时自动泛回 2000 暖光），并在顶栏统一更新暂定名《千禧之梦》。
3. **不碰什么**：**零修改 `src/engine/` 与 `src/types/`**（保持 `SAVE_VERSION = 4` 与 12 模块纯度）；若需支持多页翻页对话 `dialoguePages[]`，另起极小契约修订项单独确认，不在本单夹带。
4. **制作人确认与默认选型**（2026-12-14 拍板）：
   - 画风母体：`[x] 01 柔和水彩图志` / `[ ] 05 粗干笔墨线淡彩` / `[ ] 06 四色套印孔版画` / `[ ] 07 千禧 35mm 廉价胶片` / `[ ] 另试方向`
   - 滤镜默认压纹：`[x] atlas 轻棉纸（推荐默认）` / `[ ] film_grit 重颗粒胶片` / `[ ] risograph 粗印报半调` / `[ ] raw 极克制无叠加`
   - 地图与账本比重：`[x] 左/右克制收拢，优先留给地图与人物画面（推荐默认，右侧收至 360px）` / `[ ] 维持当前 Phase 0B 布局只换视觉皮肤`
5. **验收标准**：`pnpm run check` 全绿、`pnpm run smoke` 桌面（`1280×720`）+ 移动（`390×844`）`0px` 溢出且 `0` 报错，并输出对比截图交制作人实玩验收。

---

## 二、允许修改的文件白名单

- `src/styles/**`（新增/重构图志主题 Token、排版阶梯与文学舞台样式；复用 `eraFilters.ts` / `era-filters.css`）
- `src/map/**`（将 MapLibre GL v6 离线底图重配色为「当代纸质中国公路交通图册」：温灰棉纸陆地、柔灰水系、经纬淡刻度、红褐国道/铁路语义层级，并响应年份色板插值）
- `src/ui/**`（顶栏更名 `千禧之梦（暂定）`、市场/货仓/行囊面板换装与信息降噪、**重构 `EventModal.tsx` 为双形态容器**：轻量路遇卡 vs 带氛围图与素底半身像的文学对话舞台、增强 `ChronicleModal.tsx` 纪事长卷与回忆回暖质感、保留 `/?dev=1` 导演台兼容）
- `public/assets/scenes/**` & `public/assets/portraits/**`（**仅在画风母体拍板后**，将定稿试片经 `process_art.py` 压为 WebP ≤ 250 KB / ≤ 80 KB 放入，用于叙事容器占位演示；未拍板前不写入 `public/assets/`）
- `docs/ledger.html`、`docs/PROGRESS.md`、`docs/tasks/00-QUEUE.md`（收工登记）

### 明确禁止触碰
- `src/engine/**`（零 diff）
- `src/types/**`（零 diff；`dialoguePages[]` 与 `eraTimeline` 文化标签字段留待另单评估）
- `src/content/scenarios/_seed-minimal/**`（除必要暂定名标题字段外不改经济数值与规则；若改标题须保证 `lint:content` 0 error / 0 warning）
- `.secrets/**`、`main` 分支

---

## 三、关键设计与红线检查项

1. **零原生 Emoji**：全部状态与分类徽章继续走 `Icons.tsx` 定制细线 SVG（统一改为炭墨/铁路绿/票据红色值）。
2. **双重隐私与零强制**：未访（`fog`）城镇绝不泄露精确报价；NPC 通讯录与文学对话舞台**绝不出现任何 `trustScore` 数字或进度条**；`lifeTracks` 入口保持温和折叠、零催促。
3. **字体与数字**：正文叙事与标题采用衬线宋体栈（`Source Han Serif SC` / `Noto Serif SC` / `Songti SC` / `STSong`），金额/日期/里程/年份统一 `font-variant-numeric: tabular-nums` 等宽对齐。
4. **不引入重型外链**：保持 100% 离线可运行（零外链 Google Fonts 阻塞、零在线瓦片硬依赖）。
5. **交互可达性**：开工编写/改动 HTML/CSS/弹窗前，按规范复查 `modern-web-guidance` 对话框/折叠面板/对比度条款；`EventModal` 支持 `Esc` / 键盘焦点管理；尊重 `prefers-reduced-motion`。
6. **无头与视觉验证**：
   - `pnpm run check` exit `0`
   - `pnpm run smoke` exit `0`（人工 `read_file` 审查桌面主界面、移动主界面）
   - 补拍 `/?dev=1` 触发的「文学对话舞台」「`MTR-2000` 随身机」「《五年纪事》回忆回暖」「2000 vs 2018 地图色温对照」截图，存入 `.local-evidence/step4/` 并拼合 preview artifact。

---

## 四、完成定义（DoD）

- 所有白名单外目录零改动，`dist/` 不含 `studio.html`；
- 看板将 `TASK-20261210-04` 归入 **`待你验收`**（严禁提前标 `已验收`），附人工试玩验收清单与 1 页终审简报；
- 线性历史提交，**不自动合入 `dev`/`main`，不自动 `git push`**。
