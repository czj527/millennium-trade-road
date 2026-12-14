# BRIEF｜TASK-20261214-02｜3D 组（GPT 6.3 Astra）：2000 年像素低模 3D 时代书桌资产包与骨骼动画

- **任务编号**：`TASK-20261214-02`
- **任务级别**：M（3D 美术与交互动画专项）
- **所属专业组**：**2. 3D 场景与着色器组**（主力模型：**GPT 6.3 Astra**）
- **目标分支**：`feat/godot4-3d-desk-2000`（基于 `feat/godot4-pixel3d-foundation` 切出；严禁自行合并 `dev`/`main` 或 `git push`）
- **必读前置规范**：
  1. [AGENTS.md](../../../AGENTS.md)（v3.0）
  2. [ARCH-002-Godot4架构与5组接口契约.md](../../architecture/ARCH-002-Godot4架构与5组接口契约.md)（重点第三节 `3D_ASSET_SPEC v1.0`）
  3. [ART_BIBLE.md](../../architecture/ART_BIBLE.md)（v3.0 像素低模 3D 铁律与第一幕 2000 钨丝与绿皮色板）

---

## 一、5 行人话版目标（派单前速览）

1. **做什么**：把当前原型里用程序化方块/圆柱拼出来的 2000 年书桌，升级为真正精美、有手工倒角和年代质感的 **Low-Poly 像素贴图 3D 书桌模型包（`desk_2000.glb`）** 及可复现的 **Blender 4.x `bpy` 生成脚本**。
2. **包含哪些物件**：老式抽屉木桌 + 绿玻璃罩黄铜折臂台灯（带拉绳）+ 窗框与窗台 + **带折痕骨架的折叠中国公路图** + **带弧形翻页骨架的蓝皮线装账本** + **诺基亚风格 2000 天线直板机** + 掉瓷搪瓷缸 + 老式台历/车票/钢笔。
3. **核心动画**：必须内置可由 Godot `AnimationPlayer` 直接播放的平滑骨骼动画：`unfold_map` / `fold_map`（地图舒展与折回）、`open_ledger` / `flip_next` / `flip_prev` / `close_ledger`（账本开合与纸页柔和弯曲翻动）、`pickup_phone` / `putdown_phone`。
4. **绝不踩的坑**：严禁写实高模和光滑塑料 PBR；所有贴图严格 `64–128 px/m` 整数倍像素画风格（无损 PNG、Nearest 采样），且保留 3 个 `SubViewport` 动态 UV 槽位（让 Godot 实时把中文点阵账目与手机绿屏渲染到 3D 物件上）。
5. **怎么交卷**：交付 `scripts/blender/build_desk_2000.py` + `godot/assets/models/desk_2000/desk_2000.glb`（及可选替换接线），在 Godot 4.7.2 中通过 `--capture-preview` 输出对比截图并回填 `REPORT.md`。

---

## 二、授权修改白名单（严禁触碰目录外文件）

- `scripts/blender/build_desk_2000.py`（新建：无头可复现 Blender 4.x `bpy` 建模、UV 展开、骨骼绑定、动画烘焙与 `.glb` 导出脚本）
- `godot/assets/models/desk_2000/**`（`.glb` 与无损 `.png` 像素贴图，严禁 `.jpg`）
- `godot/scenes/desk/desk_hub.gd`（仅允许加载 `desk_2000.glb` 并绑定 `AnimationPlayer` 与 3 个 `SubViewport` 材质槽，**严禁破坏既有信号名、状态接口与键盘 1–4 年代预览**）
- `godot/shaders/pixel_dither.gdshader`（可选微调抖动参数）
- `docs/tasks/TASK-20261214-02-3d-desk-assets-gpt/REPORT.md`

**严禁修改**：`godot/scripts/core/**`、`godot/data/**`、`godot/scenes/map/**`、`godot/scenes/town/**`、`src/**`、玩家可见剧情文案。

---

## 三、硬性技术与审美契约（逐条核验）

1. **坐标系与桌面基准**：glTF 2.0 右手系 Y-up，`1 unit = 1m`，玩家坐于 `+Z` 看向 `-Z`；书桌台面顶面精确位于 **`Y = 0.000`**，桌面宽 `1.60m × 深 0.86m`。
2. **面数与风格**：整套场景总三角面控制在 **4,000 – 12,000 tris**；物件带克制手工倒角，粗糙度木/纸 `0.85–0.96`、搪瓷/塑料 `0.42–0.58`，杜绝镜面塑料高光。
3. **节点与锚点命名（一字不差对齐 `ARCH-002` §3.2）**：
   - `DeskEnvironment`、`Prop_MapFolded`、`Prop_LedgerBook`、`Prop_PhoneHandset`、`Prop_DeskLamp`（含 `LampBulb`）、`Prop_EnamelMug`（含 `Anchor_Steam`）
   - 相机空节点锚点：`Cam_DeskIdle`、`Cam_MapFocus`、`Cam_LedgerFocus`、`Cam_PhoneFocus`
4. **动画片段命名（`AnimationPlayer`）**：
   - `unfold_map`（0.75s，多折纸板带轻微纸张弹性依次展平，零穿模）与 `fold_map`
   - `open_ledger`（0.65s，封面掀开 `168°` + 内页微拱）、`flip_next`（0.45s，单页弧形翻过）、`flip_prev`、`close_ledger`
   - `pickup_phone`（0.50s，平滑抬起面向镜头）、`putdown_phone`
5. **动态 `SubViewport` 材质槽位（独立材质名 + UV 铺满 `0..1` 正向无镜像）**：
   - `Mat_PhoneScreen`（手机液晶屏面片）
   - `Mat_LedgerLeftPage` 与 `Mat_LedgerRightPage`（账本翻开后的左右双页）
   - `Mat_MapPreview`（折叠地图展开后的地图内页）
6. **像素贴图洁净度**：所有嵌入或伴生贴图采用 2000 钨丝与绿皮限色板，像素密度 `64–128 px/m` 一致，零伪汉字、零模糊渐变。

---

## 四、交卷门禁

1. `node scripts/check_repo.mjs` 退出码 `0`；
2. `python scripts/check_pixel_art.py` 退出码 `0`；
3. `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --headless --path godot res://tests/test_runner.tscn` 退出码 `0`；
4. `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --path godot -- --capture-preview` 输出 `.local-evidence/godot-preview/01..06.png` 且逐张核验无穿模、无过曝、文字正向清晰；
5. 若本机暂未安装 Blender，优先把完整 `scripts/blender/build_desk_2000.py` 与已导出的 `desk_2000.glb`（或明确说明需在有 Blender 环境执行一步导出）记入 `REPORT.md`。
