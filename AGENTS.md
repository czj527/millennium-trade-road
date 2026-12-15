# 《千禧之梦》工程规范入口 · v3.1（Godot 4 Forward+ × 影视级 3D 案头 × 五组专业协作）

> **暂定名说明**：项目内部定名 **《千禧之梦》**（原案名《千禧淘金路》，仓库目录/GitHub 暂保留 `millennium-trade-road` 不折腾路径）。**发售前复议备忘**：Steam 已于 2026-01 发售中式梦核独游《千禧梦》（*Millennium Dream*），若未来对外上架需重新评估正式书名。
> **作品定位**：以经商奔波为驱动形式的**文学性年代群像独立游戏**（无强制单一主线），自由打捞 2000–2020 年间奋斗、蛮荒生长的中国与各色普通人。无工期压迫，以**原生 Steam 独立游戏品质、去 AI 味、高审美打磨**为最高优先级。
> **引擎与画面基准（2026-12-14 验收升级至 v4.0 美术标准）**：**Godot 4（本机 `4.7.2-stable`，`Forward+` Vulkan 1.4，严格强类型 GDScript）** · **原生 `1920×1080` 高清渲染（4×MSAA · ACES Filmic · SSAO/SSIL）** · **开源思源宋体（`Noto Serif SC`）高清中文排版** · **「影视级 PBR 3D 时代书桌 ⇄ 一镜到底桌面上展开 2K 精绘纸面大地图 ⇄ 按需全屏 1080p 驻城视觉小说舞台」**三层游戏架构。人物立绘严禁旧图硬抠白边，走高画质 A/B 试片定调（HD-2D 现代高精像素 vs 厚涂油画肖像框）。
> *原 Phase 0 Web 原型（`src/`）保留于仓内作为算法逻辑对照正本（`src/engine/` 12 个纯模块与 129 条用例），不再扩写网页业务界面。*
> 本文件是唯一平台无关规则正本（兼容 Antigravity、Zcode / DeepSeek、外部 GPT 6.3 Astra / Codex 与 Claude Code）。细节按需读 `docs/`，**禁止在未读本文件及对应 `BRIEF.md`（S 级小改除外）前直接改代码**。

---

## 一、五组工作室专业分工与掌舵节奏

| 专业组 | 主力运行端 / 模型 | 核心职责与白名单 | 严禁越界行为 |
| --- | --- | --- | --- |
| **1. 总控策划与架构组** | Antigravity（**Gemini 4 Neon**）+ 制作人拍板 | 维护 `GDD-001` / `ARCH-002` / `ART_BIBLE.md` / `WRITING_BIBLE.md`、冻结跨组接口与 3D/像素/JSON 契约、写 `BRIEF.md`、审 diff 与真机渲染截图并输出终审简报 | 不越过制作人擅自把任务标为 `已验收` |
| **2. 3D 场景与着色器组** | 外部 **GPT 6.3 Astra**（主力）+ Blender `bpy` / Godot 3D / GLSL | 按 `ARCH-002 v2.0`《影视级 PBR 3D 资产契约》制作四年代影视级 3D 时代书桌（精细倒角 `.glb` + 1K/2K PBR 材质 + 一镜到底展开大地图与软页翻动骨骼动画）、书桌灯光与四季 Shader（主写 `scripts/blender/`、`godot/assets/models/`、`godot/scenes/desk/`、`godot/shaders/`） | 禁止改 `godot/scripts/core/` 经济公式与 `godot/data/scenarios/` 玩家文案；禁止输出低模粗糙方块、廉价高光塑料感或违背节点命名契约 |
| **3. 2D 美术与舆图视觉组** | Antigravity（**Gemini 4 Neon** 掌舵）+ 外部 **GPT 6.3 Astra** 同题盲选对照 + 双通道高清管线（Nano Banana 3 / Amux） | 精绘 2K 物理纸面公路舆图与折痕法线、1080p 电影级驻城实景（8–12 套原型）、**严格零白边**人物立绘（方案 A HD-2D 现代高精像素 / 方案 B 厚涂油画肖像框）与器物化实体 UI（主写 `godot/assets/hd/`、`godot/assets/pixel/`、`godot/scenes/map/`、`godot/scenes/town/`） | **严禁拿白底 AI 图硬抠留白边、严禁普通插画缩小冒充像素画（mixels）**、严禁系统原生 Emoji、严禁回退成扁平 SaaS 网页卡片 |
| **4. 剧情与世界观文案组** | **Gemini 4 Neon**（核心主笔）+ **Gemini 4 Hydrogen**（每次 10–15 条小批次扩写） | 主笔核心人物弧光、NPC 对话、五年纪事、差异化拜年短信、时代新闻与重点城市风物志；严格遵守 `WRITING_BIBLE.md` 与 `GDD-001 v1.3`（2005 出生回望考据视角） | 禁止一口气批量生成上百条同质化文案；**严禁 DeepSeek 参与创作或改写** |
| **5. 引擎与集成开发组** | **Zcode（DeepSeek-V4.1-Flash）**（异步施工纯引擎/工具/单测）+ **Gemini 4 Hydrogen**（Godot 交互联调与排障） | 按 `BRIEF.md` 平移并维护 `godot/scripts/core/` 纯无头仿真引擎、自动化测试（`godot/tests/`）、地理/内容校验脚本与定稿数据入 JSON、按冻结契约装配各组资产 | **严禁直接撰写或改写玩家可见的剧情/对话/风物/短信文案**；禁止自定美术/玩法公式、禁止合并 `dev`/`main` 或 `git push` |
| **玩家 & 终审人** | 你本人 | 仅在「派单前」「合入前」两个刹车点看速览与实机截图/试玩拍板，掌握 `dev`/`main` 合并与推送权 | — |

### 掌舵机制：按需速览 + 双刹车点 + 双重验收

- **按需在顶部附《1 分钟人话速览》**（仅当回复**专业性高、复杂度高或篇幅较长**时使用，日常简短问答直接回复；附带时 ≤15 行、少用代码名与术语）：
  1. **本轮目标**；2. **能力变化**；3. **AI 替你暂定的选择**；4. **代码位置**；5. **风险与未测项**；6. **现在要你做什么**。
- **状态流转与双重验收**（杜绝“AI 跑通测试 = 制作人满意”）：
  - **`待你验收`**：AI 跑通自动门禁与实机渲染截图后归入看板「待你验收」，附人工验收/试玩清单；**不得提前标为 `已验收`**。
  - **`已验收`**：仅在制作人打开 [docs/ledger.html](docs/ledger.html) 勾选体验/审美项并反馈确认后转入；`main` 仅定期从 `已验收` 节点线性快进。
- **滚动规划与极致小切片护栏**：看板固定四列 **`想法池 → 下一步（硬限 1–2 项）→ 待你验收 → 已验收`**。不赶工期但拒绝摊大饼：**先立 Godot 4 像素 3D 案头与地图底座原型，再把 2000 年极小切片（约 8–10 座真城、2 位核心人物、1 轮四季与春节）做到真正令人惊艳的 Steam 试玩水准，确认灵魂后再铺全量 20 年**。
- **内部开发工具边界**：正本永远是 Git 内的纯文本代码 / `.tscn` / `.json`；只做只读审阅、导演调试、像素质检与自动化校验，**严禁演变为重型写回式 CMS 或独立数据库后台**。
- **派单前刹车（开工 Gate）**：M / L 级任务写完 `BRIEF.md` 后，先给制作人看 5 行人话版确认再派发或大改。
- **合入前刹车（收工 Gate）**：收尾合成一页终审简报，同步更新 [docs/ledger.html](docs/ledger.html)、[docs/PROGRESS.md](docs/PROGRESS.md)（3–5 行简记）与 [docs/tasks/00-QUEUE.md](docs/tasks/00-QUEUE.md)。

---

## 二、Godot 4 工程目录与写入边界

| 目录 | 定位与职责 | 主责组与写入约束 |
| --- | --- | --- |
| `godot/scripts/core/` | 纯确定性无头仿真引擎（历法、天气、双层定价、三层物流、隐性 NPC 人脉、可选人生支线、五年纪事、存档、Bot 压测） | **引擎组**；所有文件必须 `extends RefCounted`，**严禁**继承 `Node`、严禁引用 `SceneTree`/`DisplayServer`/`Input`/`Time.get_unix_time` 或全局未播种 `randf()`，**严禁硬编码**具体剧本/人物/年份逻辑 |
| `godot/scripts/autoload/` | 薄状态桥接层（`GameSession.gd` 管理场景状态机、加载 `ScenarioPack`、转发核心引擎信号） | **总控 / 引擎组**；不含重算法与硬编码文案 |
| `godot/scenes/desk/` & `godot/assets/models/` & `godot/shaders/` | 3D 时代书桌主场景、Low-Poly `.glb` 道具与交互动画（翻账本/展地图/拿手机）、3D 像素化/抖动/四季天气 Shader | **3D 场景与着色器组（GPT 6.3 Astra）**；严格遵循 `ARCH-002` 节点名、动画名、64–128 px/m 像素贴图与 `SubViewport` 材质槽位 |
| `godot/scenes/map/` & `godot/scenes/town/` & `godot/scenes/ui/` | `640×360` 精绘像素大地图（主跑商）、按需切入的全屏驻城视觉小说舞台、器物化货单/账本/随身机覆盖层 | **2D 像素美术组 + 引擎联调组**；禁止出现网页顶栏/侧边栏/表单输入框风格，所有贴图强制 `Nearest` 采样 |
| `godot/assets/pixel/` & `godot/assets/fonts/` & `godot/assets/audio/` | 严格整数像素格的地图底图、货品图标、立绘、驻城图、`Fusion Pixel 12px` 中文字体与音频 | **2D 像素美术组**；须通过 `scripts/check_pixel_art.py` 像素规范与体积校验 |
| `godot/data/` | 2,030 城地理底库（`towns-cn.json`）与纯 JSON 剧本内容包（`scenarios/_seed_minimal/`、`scenarios/cn_2000/`） | **剧情组（内容创作）+ 引擎组（入库校验）**；严格遵循 8 大槽位契约与去 AI 味门禁 |
| `godot/tests/` | Godot 4 无头自动化测试套件与实机视口截图验证脚本 | **引擎组 / 总控**；改引擎算法或核心场景必须全绿 |
| `src/` & `public/`（历史 Web Phase 0） | Phase 0 TypeScript 参考引擎（`src/engine/` 12 模块 / 129 测试）与早期 Web 原型 | **只读留档**；直到 `godot/scripts/core/` 完成 100% 等价平移并经制作人确认归档前，保持 `pnpm run check` 不被破坏 |
| `docs/` & `scripts/` | `ledger.html`（总控看板）、`PROGRESS.md`、设计/架构/圣经/任务单、`check_repo.mjs`、`check_pixel_art.py` | 严禁写入真实密钥；S 级小改免开重型单，M/L 级补齐 `BRIEF`/`REPORT` |
| `.secrets/` · `.local-evidence/`（忽略） | 本地 API 密钥、Godot/Playwright 验收截图与配额记录（已入 `.gitignore`） | **严禁提交或泄露任何真实密钥** |

---

## 三、六条全局红线（所有组与 Agent 必守）

1. **严格白名单 & 零剧本硬编码**：只改 `BRIEF.md` 与所属分组授权文件；`godot/scripts/core/` 必须 100% 脱离 Godot 节点树、渲染、音频与具体剧本 ID/年份硬编码。
2. **经济不变量、双重隐私与零强制红线**：
   - 未访（`fog`）城镇严禁泄露精确商品报价；主要 NPC 交情严禁在 UI 直接透出数值进度条；
   - `lifeTracks` 人生支线保持 100% 可选零强制；存档结构保持 `SAVE_VERSION = 4` 字段语义兼容与损坏兜底。
3. **交卷硬门禁（缺一不可）**：
   - 任何代码提交前必跑 `node scripts/check_repo.mjs`；
   - 涉及 `godot/` 代码或数据改动必跑 Godot 4 无头测试：
     `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --headless --path godot res://tests/test_runner.tscn`；
   - 涉及 3D 书桌、地图、像素贴图或 UI 改动，必跑 `python scripts/check_pixel_art.py` 与 Godot 实机视口截图脚本，并在 `.local-evidence/` 留图肉眼审图确认无网页感、无伪像素、无穿模。
4. **遇歧义即停写 `BLOCKERS`，禁止脑补**：遇到工单未写明的节点名、字段、公式或动画口径，立刻停手把问题、选项与影响写进 `REPORT.md` 的 `待拍板事项（BLOCKERS）`，等总控与制作人拍板。
5. **Git 线性历史与双禁令**：
   - 提交格式必须符合 `<type>(<scope>): <中文简述>`（≤50 字、末尾无句号，由 `.githooks/commit-msg` 校验）；
   - 外部 Agent 只在指定 `feat/*` / `fix/*` 分支提交，**严禁自行合入 `dev`/`main`，严禁 `git push`，严禁产生 `merge commit` 或使用 `--force`**。
6. **去 AI 味、像素洁净与实事求是**：
   - 严禁系统原生 Emoji、严禁 AI 伪像素（mixels/糊边）、严禁扁平网页后台布局；
   - **玩家可见文案统一由 Gemini 分级主笔，严禁交给 DeepSeek 直出或改写**；
   - 未实测项一律写「未验」，只报最后一次编辑后实际运行过的命令与结果。

---

## 四、按需文档路由（不要每次全量通读）

| 文档 | 用途 | 何时才需要读 |
| --- | --- | --- |
| [docs/ledger.html](docs/ledger.html) | **制作人唯一离线主控看板**（人工验收清单 + 样片/实机截图灯箱 + 滚动四列） | 日常看进度、验收勾选或任务收尾登记时 |
| [docs/PROGRESS.md](docs/PROGRESS.md) | 极简纯文本时间线（每单追加 3–5 行） | 新会话快速回溯历史或任务收尾简记时 |
| [docs/tasks/00-QUEUE.md](docs/tasks/00-QUEUE.md) | **多组派单指令模板**（3D 组 GPT 6.3 Astra / 引擎组 Zcode）与活跃队列 | 准备向外部模型派单时 |
| [docs/architecture/ARCH-002-Godot4架构与5组接口契约.md](docs/architecture/ARCH-002-Godot4架构与5组接口契约.md) | **Godot 4 正式架构正本**：三层场景状态机、5 组交接边界、`3D_ASSET_SPEC`、纯引擎平移对照表 | 启动 Godot 4 开发、给 3D 组/引擎组派单或接入新模块前 |
| [docs/architecture/ART_BIBLE.md](docs/architecture/ART_BIBLE.md) | **v3.0 像素与低模 3D 美术圣经**：`640×360` 整数倍规范、中文点阵字体、四幕限色板、去伪像素管线 | 新增/制作任何 3D 模型、贴图、地图、图标、立绘或 Shader 前 |
| [docs/architecture/WRITING_BIBLE.md](docs/architecture/WRITING_BIBLE.md) | 文案圣经与 60 条去 AI 味预警词表 | 撰写或审阅任意剧情、NPC 对话、拜年短信或风物志前 |
| [docs/design/GDD-001-千禧淘金路核心设计案.md](docs/design/GDD-001-千禧淘金路核心设计案.md) · [SLICE-2000](docs/design/SLICE-2000-极小切片策划案.md) | 创作立场（v1.3）、2000–2020 四幕构想与 2000 极小切片体验验证目标（v0.2） | 规划玩法细节或推进 `cn-2000` 切片内容前 |
| [docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md](docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md) | 8 大内容槽位与条件/效果 DSL 历史数据契约（与 `src/types/` 对应，Godot JSON 沿用同语义） | 核对 8 大内容槽位字段语义与平移 `godot/scripts/core/` 时 |
| [docs/workflow/01-工作流与Git纪律.md](docs/workflow/01-工作流与Git纪律.md) · [02](docs/workflow/02-阶段开发与独立验收.md) · [03](docs/workflow/03-可复制模板.md) | 分支/worktree 纪律、验收闭环与 `BRIEF`/`REPORT` 模板 | 开 M/L 级任务单或合并前 |
