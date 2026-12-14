# REPORT｜TASK-20261214-01｜Godot 4 + 低模像素 3D 时代书桌底座、五组规范与可运行实机原型

## 0. 1 分钟人话速览

1. **本轮目标**：按制作人拍板，正式把游戏底座切换为 **Godot 4（严格强类型 GDScript）+ 低模像素贴图 3D 书桌 + `640×360` 高精像素大地图**，建立 **5 组专业分工规范**，并直接交付一套**可双击运行的实机验证原型**。
2. **现在多了什么**：可用本机 `Godot 4.7.2` 直接打开运行：第一人称 3D 时代书桌（点击蓝皮账本 3D 翻开看活页中文账目、点击折叠地图 3D 舒展切入大地图、点击 2000 绿屏手机拿起读信、按 `1–4` 切换 2000–2018 年代光影）+ 浙皖赣 10 座真实城镇精绘像素大地图（四季换色与雨雪粒子、像素面包车行进、紧凑实体货单与 24×24 像素货品图标、迷雾隐价）+ 全屏雨夜像素车站与强哥像素立绘视觉小说舞台；同时备齐给 **GPT 6.3 Astra（3D 组）** 与 **DeepSeek（引擎组）** 的两份即发工单。
3. **AI 替你暂定的默认选择**：Godot 渲染模式先选 `GL Compatibility`（秒开、RTX 4060 与集显均稳、像素硬边锐利）；字体直接复用本机已有开源 SIL OFL `Fusion Pixel 12px Proportional zh_hans`；历史 Web 原型（`src/`）暂保只读留档并维持 `pnpm run check` 全绿，待引擎组平移完毕再决定是否归档。
4. **代码位置**：独立线性分支 `feat/godot4-pixel3d-foundation`（基于 `feat/literary-shell-v2 @ f774075` 切出），**未合入 `dev`/`main`，未推送**；`src/engine/` 与 `src/types/` 零改动。
5. **风险与未测项**：当前 3D 书桌物件为程序化低模占位（精细 Blender `.glb` 倒角与软纸骨骼翻页留给 `TASK-20261214-02` 3D 组）；完整 12 模块经济引擎平移留给 `TASK-20261214-03` 引擎组；尚未接入实机音频（翻书/展图/雨声）与 Windows 导出打包实测。
6. **现在要你做什么**：打开 Godot 4.7.2 亲自点一点 `godot/project.godot`（或先看 6 张实机截图），确认这套“像游戏”的感觉对味后，拍板是否同时派发 **3D 组（GPT 6.3 Astra）** 与 **引擎组（DeepSeek）** 两张首单。

---

## 一、核心交付清单

### 1. 五组工作室规范与技术契约
- `AGENTS.md`（升至 **v3.0**）：正式升级为 5 组专业分工矩阵（总控策划架构 / 3D 场景着色器·GPT 6.3 Astra / 2D 像素美术与舆图 / 剧情文案·Gemini 4 / 引擎开发·DeepSeek）与 Godot 4 六条红线。
- `docs/architecture/ARCH-002-Godot4架构与5组接口契约.md`（v1.0）：三层游戏状态机、`godot/` 目录拓扑与白名单、`3D_ASSET_SPEC v1.0`（坐标系/节点名/动画片段名/像素密度/3 个 `SubViewport` 动态槽位）、12 模块引擎平移对照表与自动化门禁命令。
- `docs/architecture/ART_BIBLE.md`（升至 **v3.0**）：正式确立 `640×360` 整数倍缩放、禁止 AI 伪像素（mixels）、Low-Poly 像素贴图 3D 案头与四幕索引色板。
- `docs/tasks/TASK-20261214-02-3d-desk-assets-gpt/BRIEF.md`（3D 组首单）与 `docs/tasks/TASK-20261214-03-godot-core-port-deepseek/BRIEF.md`（引擎组首单）及 `docs/tasks/00-QUEUE.md` 双组派单模板。

### 2. Godot 4.7.2 可运行像素 3D 垂直原型（`godot/`）
- `godot/project.godot`：`640×360` 整数倍 viewport 拉伸、`Nearest` 全局采样、关闭 MSAA、绑定 `Fusion Pixel 12px` 中文点阵字体。
- `godot/scripts/core/`（4 个 100% 纯 `RefCounted` 模块）：`rng.gd`、`state_machine.gd`、`era_palette.gd`、`geo_index.gd`（支持 `towns-cn.json` 紧凑列式 JSON 解析 2,030 座真城 + 同名城镇防误配测距）。
- `godot/scenes/desk/desk_hub.{tscn,gd}` + `godot/shaders/pixel_dither.gdshader`：2000 钨丝绿罩台灯 3D 书桌、4×4 Bayer 有序抖动像素后处理、窗外雨夜与热气动画、3D 展开地图/翻开活页账本/拿起绿屏手机动画、`1–4` 键实时跨 2000–2018 光影演进。
- `godot/scenes/map/grand_map.{tscn,gd}` + `godot/shaders/map_season.gdshader`：浙皖赣 10 座真实城镇精绘像素底图、四季动态着色与雨雪粒子、移动像素面包车、紧凑实体过磅货单（5 枚 `24×24` 像素图标 + 未访城镇迷雾隐价 + 零同城套利）。
- `godot/scenes/town/town_stage.{tscn,gd}`：全屏像素量化雨夜县城长途站 + 实时斜雨 + 透明像素半身立绘 `qiang_2000.png` + 底部像素对白栏。
- 工具与门禁：`scripts/check_repo.mjs`（新增 `godot/scripts/core/` 纯度与防 JPG 校验）、`scripts/check_pixel_art.py`（像素规范与防混杂色阶检测）、`scripts/build_prototype_pixels.py`（程序化像素贴图 + 固定色板 Bayer 量化管线）。

---

## 二、自动化门禁与实机肉眼审图记录

- `node scripts/check_repo.mjs` → **PASS**（`ts-engine=12 pure | gd-core=4 pure | towns-cn=2030 | web-assets=4 ok | no tracked secrets`）
- `python scripts/check_pixel_art.py` → **PASS**（`checked=9 png files | warnings=0 | errors=0`）
- `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --headless --path godot res://tests/test_runner.tscn` → **PASS**（**27/27 全绿**，含 2,030 城加载、义乌↔景德镇实距 `278.2 km`、迷雾隐价 `-1`、零同城套利、全部场景与着色器加载）
- `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --path godot -- --capture-preview` → **PASS**（RTX 4060 实机输出 6 张 `1280×720` PNG 至 `.local-evidence/godot-preview/01..06.png`）
- 肉眼逐张审图修复记录：修复 `map_season.gdshader` 整型除法报错、修复台灯灯罩遮挡聚光灯阴影与高曝白问题、修复 `GeoIndex` 跨省同名县市误配（导致黄山连线越界）、优化货单随选中城镇左右避让防遮挡。
- `pnpm run check` → **PASS**（历史 Web 参考引擎 129/129 用例与构建零破坏）。

---

## 三、未验项

- 本机人工鼠标交互实玩手感（3D 射线拾取悬停微抬、点击展图动画流畅度、像素面包车跨城行进）；
- 音效与环境雨声（尚未接入 `godot/assets/audio/`）；
- Blender 无头导出真实 `.glb` 联调（待本机安装 Blender 或 `TASK-20261214-02` 交付后验证）；
- Windows `.exe` 导出打包实测。
