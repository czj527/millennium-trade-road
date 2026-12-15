# BRIEF｜TASK-20261214-02｜3D 组（GPT 6.3 Astra）：2000 年影视级 PBR 3D 时代书桌 `.glb` 与一镜到底展图骨架（v2.0）

- **任务编号**：`TASK-20261214-02`（v2.0 升级版，废止旧版低模像素 3D 要求）
- **任务级别**：L（核心 3D 美术标杆资产）
- **所属专业组**：**2. 3D 场景与着色器组**（主力执行：**GPT 6.3 Astra**）
- **目标分支**：`feat/godot4-3d-desk-2000`（基于 `feat/godot4-pixel3d-foundation` 切出；严禁自行合并 `dev`/`main` 或 `git push`）
- **必读前置规范**：
  1. [AGENTS.md](../../../AGENTS.md)（v3.1）
  2. [ARCH-002-Godot4架构与5组接口契约.md](../../architecture/ARCH-002-Godot4架构与5组接口契约.md)（v2.0，重点 §3 `3D_ASSET_SPEC v2.0`）
  3. [ART_BIBLE.md](../../architecture/ART_BIBLE.md)（v4.0 1080p `Forward+` 影视级 PBR 标准）

---

## 一、5 行人话版目标（派单前速览）

1. **做什么**：把当前原型里用于占位验证的 3D 书桌，升级为**真正具备 Steam 影视级精细度**的 2000 年第一人称 3D 时代书桌主资产（`godot/assets/models/desk_2000/desk_2000.glb`）及可一键复现的 **Blender 4.x `bpy` 建模/烘焙/导出脚本**（`scripts/blender/build_desk_2000.py`）。
2. **核心物件与精致度要求**：带精细倒角与抽屉黄铜拉手的老式胡桃木书桌、暗绿桌垫、带关节旋钮与拉绳的绿玻璃罩黄铜银行家台灯、窗框与窗台、**带 3×2 骨骼折痕展开动画的折叠中国公路图志（展开后严格 `0.92m × 0.5175m` 承接一镜到底俯拍）**、**带四眼装订线与弧形软页翻动骨骼的蓝布线装《行商手记》**、**带立体浮雕橡胶按键的 2000 直板天线随身机**、卷边微掉瓷搪瓷缸、英雄风格绿杆金环钢笔与老式客运车票。
3. **材质与渲染基准**：面向 **Godot 4.7.2 `Forward+`（Vulkan）1920×1080 + ACES Filmic + SSAO/SSIL**，使用 **1K/2K PBR 贴图集（Albedo + Normal + Roughness + Metallic/AO）**，彻底告别低模方块感与塑料高光；纸张类反照率压在 `0.72–0.80` 防过曝。
4. **零代码自动挂载**：`godot/scenes/desk/desk_hub.gd` 已预置自动加载槽，只要按 `ARCH-002 §3` 保留全部节点名、相机锚点、`AnimationPlayer` 动画名与 4 个 `SubViewport` 动态材质名（`Mat_MapPreview`、`Mat_LedgerLeftPage`、`Mat_LedgerRightPage`、`Mat_PhoneScreen`），把 `desk_2000.glb` 放进指定路径即可无缝替换运行！
5. **双产物交付要求**：优先同时交付 **① 完整无头可复现 `scripts/blender/build_desk_2000.py`** 与 **② 已打包贴图导出的成品 `godot/assets/models/desk_2000/desk_2000.glb`**（若你运行环境无 Blender，则把脚本写到零外部依赖、单条 `blender --background --python scripts/blender/build_desk_2000.py` 即可出成品并在 `REPORT.md` 标明）。

---

## 二、授权修改白名单（严禁触碰目录外文件）

- `scripts/blender/build_desk_2000.py`（新建：Blender 4.x `bpy` 完整建模、倒角/平滑法线、UV 展开、程序化或实拍级 2K PBR 烘焙、骨骼绑定与 glTF 2.0 `.glb` 导出脚本）
- `godot/assets/models/desk_2000/**`（`desk_2000.glb` 及 1K/2K 无损 PNG PBR 贴图）
- `godot/scenes/desk/desk_hub.gd`（仅允许微调与外部 `.glb` 联动的灯光/相机插槽，**严禁破坏既有信号、一镜到底俯拍点城交互与 `1–4` 年代光影切换**）
- `docs/tasks/TASK-20261214-02-3d-desk-assets-gpt/REPORT.md`

**严禁修改**：`godot/scripts/core/**`、`godot/data/**`、`godot/scenes/map/**`、`godot/scenes/town/**`、`src/**`、玩家可见剧情文案。

---

## 三、硬性技术与审美验收清单

1. **坐标与桌面基准**：glTF 2.0 右手系 Y-up，`1 unit = 1m`，玩家坐于 `+Z` 看向 `-Z`；书桌台面顶面精确位于 **`Y = 0.000`**（宽 `1.72m × 深 0.94m`）。
2. **影视级几何精度**：整套场景 **25,000 – 80,000 triangles**；所有木桌、账本、手机硬边必须有真实倒角（Bevel）+ 加权法线；曲面物件（台灯底座与灯罩、搪瓷缸、钢笔、天线）≥ 32–48 段光滑细分，零棱角锯齿。
3. **固定节点与锚点名（一字不差对齐 `ARCH-002 v2.0 §3.2`）**：
   - `DeskEnvironment`、`Prop_MapFolded`、`Prop_LedgerBook`、`Prop_PhoneHandset`、`Prop_DeskLamp`（含 `LampBulb`，灯罩关闭阴影投射）、`Prop_EnamelMug`（含 `Anchor_Steam`）、`EraClutter`
   - 相机空节点：`Cam_DeskIdle`、`Cam_MapFocus`、`Cam_LedgerFocus`、`Cam_PhoneFocus`
4. **必需 `AnimationPlayer` 动画片段**：
   - `unfold_map`（0.75s，3×2 纸面沿折痕骨骼依次舒展至 `0.92m × 0.5175m` 平铺桌面，带细微纸张起伏弹性、零穿模）与 `fold_map`（0.65s）
   - `open_ledger`（0.65s，封面掀开 + 内页自然拱起）、`flip_next`（0.45s，单页柔和弧形翻过）、`flip_prev`、`close_ledger`
   - `pickup_phone`（0.50s，平滑抬起面向镜头）与 `putdown_phone`
5. **四个动态 `SubViewport` 材质槽位（独立材质名，UV 铺满 `0..1` 正向无镜像）**：
   - `Mat_MapPreview`（展开后的 `0.92m × 0.5175m` 大地图内页）
   - `Mat_LedgerLeftPage` 与 `Mat_LedgerRightPage`（账本翻开后的左右双页）
   - `Mat_PhoneScreen`（手机液晶屏面片）
6. **审美红线**：绝不出现“低模像素块”或“廉价光滑塑料感”；所有材质在 `Forward+` 暖钨丝光下呈现真实木纹微反光、织布肌理、磨砂金属、微黄棉纸质感且不过曝。

---

## 四、交卷门禁

1. `node scripts/check_repo.mjs` 退出码 `0`；
2. `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --headless --path godot res://tests/test_runner.tscn` 退出码 `0`；
3. `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --path godot --borderless --resolution 1920x1080 -- --capture-preview` 输出 7 张 1080p 实机图，核验无穿模、无纸面过曝、无文字镜像、无黑影遮挡，并在 `REPORT.md` 附 1 分钟人话速览与原始输出。
