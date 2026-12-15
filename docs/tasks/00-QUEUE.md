# 多组外部派单模板与活跃队列（`docs/tasks/00-QUEUE.md`）

> **一键复制所有外部 Agent 完整工单、勾人工验收项与看实机图，请直接打开 [docs/ledger.html](../ledger.html) → 「派单中心」页签**（唯一制作人总控看板，已内置每张工单的一键复制按钮与建分支命令）。
> **分工铁律**：3D 组与美术盲选组（**GPT 6.3 Astra**）专注影视级 PBR 3D 书桌与高精 2D 试片；引擎组（**Zcode / DeepSeek-V4.1-Flash**）仅承接纯算法/工具/单测与定稿数据搬运，**严禁撰写或改写玩家可见文案**。

---

## 一、复制即用：3D 组首单（GPT 6.3 Astra · `TASK-20261214-02` v2.0 影视级 PBR 3D 书桌）

```text
请先阅读根目录 AGENTS.md（v3.1）、docs/architecture/ARCH-002-Godot4架构与5组接口契约.md（v2.0，重点 §3 3D_ASSET_SPEC v2.0）与 docs/architecture/ART_BIBLE.md（v4.0），再严格按 docs/tasks/TASK-20261214-02-3d-desk-assets-gpt/BRIEF.md 在分支 feat/godot4-3d-desk-2000 上实施。

【核心视觉标准（已废止旧版低模像素 3D）】
- 目标是 1920×1080 Godot 4.7.2 Forward+（Vulkan · ACES Filmic · SSAO/SSIL）影视级 PBR 3D 时代书桌（25,000–80,000 tris），所有硬边必须真实倒角 + 平滑/加权法线，所有曲面 ≥ 32–48 段细分，配 1K/2K PBR 贴图集（Albedo/Normal/Roughness/Metallic/AO）；严禁低模像素块感、严禁廉价光滑塑料感、纸面反照率控制在 0.72–0.80 防过曝。
- 必须交付双产物：完整无头可复现 scripts/blender/build_desk_2000.py + 已打包导出的 godot/assets/models/desk_2000/desk_2000.glb（若你当前环境无 Blender，则写清零外部依赖的一键导出脚本并在 REPORT.md 标明）。
- 严格保留 ARCH-002 v2.0 §3.2 全部节点名（DeskEnvironment / Prop_MapFolded / Prop_LedgerBook / Prop_PhoneHandset / Prop_DeskLamp / Prop_EnamelMug / EraClutter）、相机锚点（Cam_DeskIdle / Cam_MapFocus / Cam_LedgerFocus / Cam_PhoneFocus）、AnimationPlayer 动画名（unfold_map 展开至 0.92m×0.5175m 16:9 承接一镜到底俯拍 / fold_map / open_ledger / flip_next / flip_prev / close_ledger / pickup_phone / putdown_phone）以及 4 个动态 SubViewport 材质槽位（Mat_MapPreview / Mat_LedgerLeftPage / Mat_LedgerRightPage / Mat_PhoneScreen）。
- 严禁触碰 godot/scripts/core/、godot/data/、godot/scenes/map/、godot/scenes/town/、src/ 与玩家可见文案；遇歧义立刻停手写入 REPORT.md 的 BLOCKERS；严禁合并 dev/main 或 git push。
```

## 二、复制即用：人物美术盲选对照单（GPT 6.3 Astra · `TASK-20261214-04`）

```text
请先阅读 docs/architecture/ART_BIBLE.md（v4.0）与 docs/tasks/TASK-20261214-04-character-art-probe-gpt/BRIEF.md，在分支 feat/godot4-art-probe-gpt 上完成 2000 年核心故人「强哥」的同题双风格高精人物盲选试片：
1. 风格 A（HD-2D 现代高精像素透明立绘）→ 保存至 godot/assets/hd/portraits/gpt_probe_qiang_2000_hd2d_a.png：参考《Coffee Talk》《风来之国》《沉没意志》，真像素逐格锐利质感、1px 深墨褐轮廓、透明底 PNG、0% 白边/紫边/糊边伪像素，严禁拿普通高分图缩小套滤镜。
2. 风格 B（去 AI 网红感的高精厚涂油画/精绘肖像）→ 保存至 godot/assets/hd/portraits/gpt_probe_qiang_2000_style_b.png：参考《极乐迪斯科》强笔触纪实肖像或原生真透明通道精绘，无内置边框、无文字、无水印、无白边。
请确保将风格 A 叠在深色背景与 godot/assets/hd/towns/station_2000_rain_hd.png 上核验 0% 白边，跑通 node scripts/check_repo.mjs 并填写 REPORT.md；严禁触碰任何脚本、场景与文案，严禁合并 dev/main 或 git push。
```

## 三、复制即用：引擎组首单（Zcode / DeepSeek-V4.1-Flash · `TASK-20261214-03`）

```text
请先阅读根目录 AGENTS.md（v3.1）与 docs/architecture/ARCH-002-Godot4架构与5组接口契约.md（v2.0 §4），再严格按 docs/tasks/TASK-20261214-03-godot-core-port-deepseek/BRIEF.md 在分支 feat/godot4-core-engine-port 上实施。
改动仅限 BRIEF 授权白名单；godot/scripts/core/ 所有脚本必须 extends RefCounted 且零 Node/SceneTree/剧本硬编码；严禁直接撰写或改写玩家可见的剧情/对话/风物/短信文案；遇歧义立刻停手写入 docs/tasks/TASK-20261214-03-godot-core-port-deepseek/REPORT.md 的「待拍板事项（BLOCKERS）」。
完成后必须跑通 node scripts/check_repo.mjs、Godot 4.7.2 无头单测（--headless --path godot res://tests/test_runner.tscn）与 pnpm run check，在 REPORT.md 顶部附 1 分钟人话速览与原始输出。
严禁合并 dev/main，也严禁执行 git push。
```

---

## 四、当前活跃任务队列（统一验收与一键复制请打开 [ledger.html](../ledger.html)）

| Task ID | 任务主题 | 负责专业组 / 执行端 | 分支 | 当前状态 | 入口 |
| --- | --- | --- | --- | --- | --- |
| `TASK-20261214-01B` | **Godot 4 `Forward+` 1080p 影视级书桌底座、一镜到底 2K 纸面大地图与 A/B 零白边人物试片台** | 总控组（Gemini 4 Neon） | `feat/godot4-pixel3d-foundation` | **待你实机验收 + 选定 A/B 人物方向** | [ledger.html](../ledger.html) · [ART_BIBLE v4.0](../architecture/ART_BIBLE.md) |
| `TASK-20261214-02` | **3D 组首单（v2.0）**：2000 年影视级 PBR 3D 时代书桌 `.glb` + Blender `bpy` 脚本 + 一镜到底展图/翻页骨骼 | 3D 场景与着色器组（**GPT 6.3 Astra**） | `feat/godot4-3d-desk-2000` | **工单已上架派单中心 · 可直接复制派发** | [BRIEF.md](./TASK-20261214-02-3d-desk-assets-gpt/BRIEF.md) |
| `TASK-20261214-04` | **美术盲选对照单**：2000 年「强哥」双风格人物立绘（HD-2D 现代高精像素 vs 高精厚涂）同台盲选 | 2D 美术盲选对照（**GPT 6.3 Astra**） | `feat/godot4-art-probe-gpt` | **工单已上架派单中心 · 可直接复制派发** | [BRIEF.md](./TASK-20261214-04-character-art-probe-gpt/BRIEF.md) |
| `TASK-20261214-03` | **引擎组首单**：将 `src/engine/` 12 个纯算法模块与 20 种子 Bot 压测无损平移至 `godot/scripts/core/` | 引擎与集成开发组（**Zcode / DeepSeek**） | `feat/godot4-core-engine-port` | **工单已上架派单中心 · 可直接复制派发** | [BRIEF.md](./TASK-20261214-03-godot-core-port-deepseek/BRIEF.md) |
