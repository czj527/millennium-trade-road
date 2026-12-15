# ARCH-002｜《千禧之梦》Godot 4 架构与五组接口契约｜v2.0

> **生效日期**：2026-12-14（经制作人实机验收后升级：保留 Godot 4 与三层交互架构，画质基线全面升级为 **原生 `1920×1080` `Forward+`（Vulkan）影视级 PBR 3D 时代书桌 × 一镜到底展开桌面 2K 精绘纸面大地图 × 1080p 驻城舞台 A/B 人物试片对比**）。
> **定位**：与 [AGENTS.md](../../AGENTS.md)（v3.1）及 [ART_BIBLE.md](./ART_BIBLE.md)（v4.0）配套的技术架构与五组交接总契约。所有专业组（含外部 **GPT 6.3 Astra** 3D 组/美术盲选组与 **Zcode / DeepSeek-V4.1-Flash** 引擎组）均只通过本文档冻结的目录、文件格式、节点名与 JSON 契约交接。

---

## 一、核心游戏循环与一镜到底三层状态机

游戏彻底摒弃网页后台壳结构，由 **1080p `Forward+` 3D 空间内的一镜到底运镜（书桌 ⇄ 桌面展开大地图 / 账本 / 随身机）** 与 **按需切入的 1080p 全屏驻城舞台** 构成：

```mermaid
stateDiagram-v2
    [*] --> DESK_HUB: 进游戏即坐到 2000 年影视级 3D 书桌前
    DESK_HUB --> GRAND_MAP: 点击桌面折叠图志（一镜到底：地图在胡桃木桌上展开 + 镜头滑入俯拍微距）
    DESK_HUB --> LEDGER_BOOK: 点击蓝布线装账本（拉近 + 弧形翻页）
    DESK_HUB --> HANDSET_VIEW: 点击桌面随身机（平滑抬起对准镜头）

    GRAND_MAP --> DESK_HUB: 点击「折回案头」/ Esc（一镜到底折回书桌）
    GRAND_MAP --> TOWN_STAGE: 遇故人 / 触发事件 / 点「入城照面」（平滑景深淡入 1080p 驻城舞台）
    GRAND_MAP --> GRAND_MAP: 在展开的 3D 纸面大地图上直接点城、看货单、驱车行进、切四季

    TOWN_STAGE --> GRAND_MAP: 结束照面，平滑回到桌上公路图志
    LEDGER_BOOK --> DESK_HUB: 合上账本
    HANDSET_VIEW --> DESK_HUB: 放下随身机
```

---

## 二、Godot 4 工程目录拓扑与五组写入白名单

本机核验运行环境：`D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64.exe`（`Vulkan 1.4 · Forward+` 已在 RTX 4060 实测通过）。

```text
godot/
├── project.godot                     # 1920×1080 Forward+ (Vulkan) · 4×MSAA · Linear 默认过滤
├── scripts/
│   ├── core/                         # 【引擎组 · DeepSeek】纯确定性无头仿真（100% extends RefCounted，零 Node）
│   │   ├── rng.gd                    # 可播种确定性 PRNG
│   │   ├── state_machine.gd          # 三层游戏态流转状态机
│   │   ├── era_palette.gd            # 跨年代光影关键帧插值
│   │   ├── geo_index.gd              # 2,030 城地理检索与 haversine 测距
│   │   └── (待 TASK-20261214-03 补齐其余 10 个核心模块至 100% 对齐 src/engine/)
│   ├── autoload/                     # 【总控 / 引擎联调组】GameSession.gd（薄桥接 + 思源宋体字体工厂）
│   └── main.gd                       # 顶层舞台编排器（原生 Forward+ 3D 根视口 + 1080p UI 层）
├── scenes/
│   ├── main.tscn
│   ├── desk/                         # 【3D 场景组 + 总控联调】影视级 3D 书桌、一镜到底运镜、GLB 自动挂载槽
│   ├── map/                          # 【UI / 地图联调组】透明 1080p 桌面地图 HUD 与实体棉纸货单
│   └── town/                         # 【美术 / 剧情联调组】1080p 雨夜驻城舞台 + 实时 A/B 人物画风对照台
├── assets/
│   ├── models/                       # 【3D 组 · GPT 6.3 Astra】四年代影视级 PBR 书桌 .glb 与 2K PBR 贴图
│   │   └── desk_2000/
│   │       ├── desk_2000.glb         # 外部 GLB 自动替换插槽（存在即自动接管程序化占位桌）
│   │       └── pbr/                  # 1K/2K Albedo + Normal + Roughness + Metallic/AO 无损 PNG
│   ├── hd/                           # 【2D 高清美术组 + GPT 盲选组】1080p/2K 高清资产
│   │   ├── map/                      # 2K 实体纸面图志底图 + 3×2 折痕法线贴图
│   │   ├── towns/                    # 1080p 驻城电影级实景背景
│   │   └── portraits/                # A/B 试片人物（方案 A 零白边 HD-2D 像素 / 方案 B 厚涂肖像框）
│   ├── pixel/                        # 严格像素规范目录（货品图标或确认后的纯像素精灵，须过 check_pixel_art.py）
│   └── fonts/                        # 开源字体回退（优先加载系统/打包思源宋体 Noto Serif SC）
├── data/
│   ├── towns-cn.json                 # 2,030 座真实中国城镇地理底库
│   └── scenarios/                    # 【剧情组写文案 + 引擎组校验入库】纯 JSON 剧本包
└── tests/
    ├── run_tests.gd                  # 无头自动化测试套件
    └── test_runner.tscn
```

---

## 三、`3D_ASSET_SPEC v2.0`（供 3D 场景组 · GPT 6.3 Astra 严格遵循）

> **升级要点**：彻底废止 v1.0 的“低模 64–128 px/m 像素方块”要求，全面转向 **1080p `Forward+` 影视级高精度 PBR 建模 + 真实倒角曲面 + 2K PBR 贴图 + 一镜到底物理展开纸质大地图骨架**。`desk_hub.gd` 已预置零代码自动挂载槽：只要按本规范把成品放至 `godot/assets/models/desk_2000/desk_2000.glb`，启动即自动接管！

### 3.1 坐标系、尺度与影视级几何精度
- **单位与朝向**：`1 unit = 1 meter`，glTF 2.0 标准右手系 Y-up，玩家坐于 **`+Z`** 面向 **`-Z`** 看向书桌与雨夜窗外。
- **桌面基准面**：书桌台面顶面精确对齐 **`Y = 0.000`**；标准尺寸 **`1.72m (X) × 0.94m (Z)`**，中心 `(0.0, 0.0, 0.0)`。
- **影视级面数预算**：单张完整 2000 时代书桌场景控制在 **25,000 – 80,000 triangles**（所有硬边必须带真实物理倒角 Bevel + 平滑法线/加权法线 Weighted Normals，曲面如绿罩台灯、搪瓷缸、钢笔、黄铜旋钮 ≥ 32–48 段平滑细分，杜绝任何锯齿多边形棱角）。

### 3.2 必须保留的固定节点名与相机锚点（一字不差）

| 节点名（glTF Empty / Mesh） | 位置参考与造型要求 | 必需 `AnimationPlayer` 动画片段名 |
| --- | --- | --- |
| `DeskEnvironment` | 做旧胡桃木抽屉书桌（含黄铜拉手、木纹接缝、桌角包边）、暗绿皮革/毛毡桌垫、老式木框玻璃窗与窗台、背景墙 | `ambient_idle`（可选） |
| `Prop_MapFolded` | 桌心（`X: 0.02, Z: 0.045`），折叠态 `0.24m × 0.31m`；**展开态必须平滑舒展为 `0.92m × 0.5175m`（严格 16:9，带 3×2 折痕微拱起伏与骨骼权重）** | `map_idle`, `unfold_map`（0.75s）, `fold_map`（0.65s） |
| `Prop_LedgerBook` | 桌左（`X: -0.49, Z: 0.085`, `rotY: +10°`），蓝靛织布线装账本（可见四眼装订线、圆弧书脊、垂落红丝带书签、微弧纸页骨骼） | `ledger_idle`, `open_ledger`（0.65s）, `flip_next`（0.45s）, `flip_prev`（0.45s）, `close_ledger` |
| `Prop_PhoneHandset` | 桌右（`X: 0.50, Z: 0.13`, `rotY: -16°`），2000 年经典炭灰直板天线机（独立浮雕橡胶数字键、银色听筒框、内凹液晶屏面片） | `phone_idle`, `pickup_phone`（0.50s）, `putdown_phone` |
| `Prop_DeskLamp` | 左后（`X: -0.58, Z: -0.26`），铸铁黄铜加重底座 + 可调关节黄铜臂 + **经典绿玻璃罩（透光薄壳、关闭阴影投射以免遮挡主光）** + 钨丝灯泡 `LampBulb` + 拉绳开关 | `lamp_toggle`（可选） |
| `Prop_EnamelMug` | 右后（`X: 0.45, Z: -0.22`），卷边蓝沿白搪瓷缸（边缘细微掉瓷、内壁深色茶水面、自然弧度握把 + 热气锚点 `Anchor_Steam`） | — |
| `EraClutter` | 英雄风格绿杆金环钢笔、2000 年浙江省客运车票、黄铜镇纸或老式撕页台历 | — |
| `Cam_DeskIdle` | 坐姿电影主镜头锚点：约 `(0.0, 0.66, 0.88)` 看向 `(0.0, 0.07, -0.08)`，FOV `40°` | — |
| `Cam_MapFocus` | **一镜到底展开地图俯拍锚点**：`(0.02, 0.74, 0.15)` 看向 `(0.02, 0.015, 0.045)`，完整框住 `0.92m × 0.5175m` 展开地图并保留周围木桌与器物边角 | — |
| `Cam_LedgerFocus` | 账本双页阅读特写锚点：约 `(-0.56, 0.56, 0.30)` 看向 `(-0.57, 0.02, 0.085)`，双页完整不裁边 | — |
| `Cam_PhoneFocus` | 随身机阅读特写锚点：约 `(0.32, 0.39, 0.50)` 看向 `(0.22, 0.30, 0.24)` | — |

### 3.3 2K PBR 材质体系与 4 个动态 `SubViewport` 材质槽位
- **PBR 贴图规范**：木桌/皮革/布纹/纸张/黄铜/塑料均配完整 **1024px–2048px** 线性空间 PBR 贴图集（Albedo、Tangent-Space Normal、ORM / Roughness+Metallic+AO），严禁单一纯色无肌理塑料感；纸面漫反射反照率压在 `0.72–0.80`（粗糙度 `0.90–0.96`），防止在 `Forward+` ACES 暖光下过曝。
- **四个预留动态材质名**（UV 铺满 `0..1` 正向无镜像，Godot `desk_hub.gd` 启动自动绑定实时画面）：
  - `Mat_MapPreview`：**展开后 `0.92m × 0.5175m` 地图内页**（Godot 实时写入 2K 浙皖赣图志 + 矢量路网 + 移动车辆，并叠加纸面折痕法线！）
  - `Mat_LedgerLeftPage` & `Mat_LedgerRightPage`：账本翻开后的左右活页（Godot 实时写入 `512×640` 思源宋体账目与五年纪事）
  - `Mat_PhoneScreen`：随身机液晶屏（Godot 实时写入 `240×256` 背光绿屏短信）

---

## 四、纯无头引擎平移对照表（供引擎组 · Zcode / DeepSeek-V4.1-Flash）

原 `src/engine/` 12 个 TypeScript 模块与 129 条用例保持为算法正本；引擎组按 1-to-1 契约平移至 `godot/scripts/core/`（全部 `extends RefCounted`，零 Godot 节点、零场景引用、**严禁撰写或改写玩家可见文案**）。详细清单见 [TASK-20261214-03 BRIEF.md](../tasks/TASK-20261214-03-godot-core-port-deepseek/BRIEF.md)。

---

## 五、全仓自动化门禁命令

1. 静态纯度与安全门禁：`node scripts/check_repo.mjs`
2. 像素目录防伪像素门禁：`python scripts/check_pixel_art.py`
3. Godot 4 无头自动化测试：
   `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --headless --path godot res://tests/test_runner.tscn`
4. Godot 4 `Forward+` 1080p 实机 7 态截图验收：
   `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --path godot --borderless --resolution 1920x1080 -- --capture-preview`
