# ARCH-002｜《千禧之梦》Godot 4 架构与五组接口契约｜v1.0

> **生效日期**：2026-12-14（制作人拍板正式由 Web 原型切换至原生 **Godot 4 + 严格强类型 GDScript + Low-Poly 像素贴图 3D 案头 + `640×360` 精绘像素大地图**）。
> **定位**：与 [AGENTS.md](../../AGENTS.md)（v3.0）及 [ART_BIBLE.md](./ART_BIBLE.md)（v3.0）配套的**技术架构与五组交接总契约**。所有 5 个专业组（含外部 **GPT 6.3 Astra** 3D 组与 **DeepSeek / Zcode** 引擎组）均只通过本文档冻结的目录、文件格式、节点名与 JSON 字段交接，互不越界、互不踩脚。

---

## 一、核心游戏循环与三层场景状态机

彻底摒弃“网页顶栏 + 固定侧边栏 + 表单弹窗”的后台壳结构，游戏由**三个全屏原生游戏态 + 两个器物覆盖态**驱动：

```mermaid
stateDiagram-v2
    [*] --> DESK_HUB: 进游戏即坐到 2000 年书桌前
    DESK_HUB --> GRAND_MAP: 点击桌面折叠地图（俯冲 + 展平动画）
    DESK_HUB --> LEDGER_BOOK: 点击线装账本（拉近 + 翻页动画）
    DESK_HUB --> HANDSET_VIEW: 点击桌面随身机（拿起贴近镜头）

    GRAND_MAP --> DESK_HUB: 休整 / 换幕 / 折起地图回到桌前
    GRAND_MAP --> TOWN_STAGE: 遇故人 / 触发剧情事件 / 主动点「入城看看」
    GRAND_MAP --> GRAND_MAP: 高频跑商（紧凑实体货单 + 车辆沿路行进 + 角落精简手机/账本）

    TOWN_STAGE --> GRAND_MAP: 结束照面 / 离开城景返回大地图
    LEDGER_BOOK --> DESK_HUB: 合上账本（含五年纪事与时代剪报）
    HANDSET_VIEW --> DESK_HUB: 放下随身机
```

### 三层各自承担的游戏体验职责

1. **第一层：`DESK_HUB`（时代之桌 · 第一人称 3D 低模像素空间）**
   - 承担 **标题入口、休整喘息、跨年代变化感受、五年纪事翻阅、随身机查信**。
   - 2000 → 2008 → 2013 → 2018 四个阶段，桌子材质、台灯、随身机形态、窗外景色与桌上留存的车票/照片随之演进。
2. **第二层：`GRAND_MAP`（精绘像素大地图 · 核心跑商主舞台）**
   - 玩家 70%+ 的买卖与行旅决策在这里完成。
   - **精绘像素中国山河与公路网**，随 **四季（春/夏/秋/冬）+ 天气（晴/雨/雪/雾）+ 年代基建生长（国道 → 高速 → 高铁）** 实时切换色板、粒子与路网。
   - 地图内买卖走**轻量实体货单**（快节奏、带彩色像素货品图标与落章反馈），随身机与简版账本以角落小物件随手呼出，不强制切回 3D 书桌。
3. **第三层：`TOWN_STAGE`（按需切入的驻城视觉小说舞台 · 全屏 2D 像素）**
   - **绝不在每次常规进城买货时强制弹出**，避免拖慢跑商手感。
   - 仅在城镇存在 **NPC 照面、剧情事件、或玩家主动点「入城逛逛」** 时切换进入：满屏 **8–12 套区域 × 年代原型像素城景**（县城汽车站、水乡码口、北方厂区、沿海市场、城中村夜市、高铁广场……）+ 动态天气粒子 + 无白框像素半身立绘 + 底部文学像素对白框。

---

## 二、Godot 4 工程目录拓扑与五组写入白名单

本机已核验运行环境：`D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64.exe`（及 `_console.exe`）。

```text
godot/
├── project.godot                     # 640×360 viewport 整数缩放 · Nearest 默认过滤 · 严格类型警告
├── scripts/
│   ├── core/                         # 【引擎组】纯确定性无头仿真（100% extends RefCounted，零 Node）
│   │   ├── rng.gd                    # 可播种确定性 PRNG（对齐 src/engine/rng.ts）
│   │   ├── dsl_runner.gd             # 统一 ConditionSpec / EffectSpec 执行器
│   │   ├── calendar.gd               # 压缩历法、四季与年代推进
│   │   ├── weather.gd                # 气候带天气演进与商机/风险系数
│   │   ├── market.gd                 # 双层定价、时代曲线、生鲜损耗、内卷（零同城套利）
│   │   ├── travel.gd                 # 三层吞吐量、基建提速、路线策略与途经点
│   │   ├── npc_contacts.gd           # 隐性交情、命运分叉、人情牌冷却、拜年短信调度
│   │   ├── life.gd                   # 100% 可选人生支线（买房/按揭/私家车/伴侣家庭）
│   │   ├── chronicle.gd              # 五年纪事与二十年终局回望
│   │   ├── storage.gd                # SAVE_VERSION=4 序列化、校验与降级兜底
│   │   ├── bot_runner.gd             # 无头启发式压测 Bot
│   │   └── game_engine.gd            # 统一命令分发门面与细粒度事件总线
│   ├── autoload/                     # 【总控 / 引擎组】GameSession.gd（薄桥接 + 场景状态机）
│   └── main.gd                       # 顶层舞台编排器（负责 3D 案头 ⇄ 像素地图 ⇄ 驻城舞台转场）
├── scenes/
│   ├── main.tscn                     # 根舞台（含全屏 640×360 像素后处理与场景容器）
│   ├── desk/                         # 【3D 场景组】3D 时代书桌场景、运镜控制器、点击拾取
│   │   ├── desk_hub.tscn
│   │   └── desk_hub.gd
│   ├── map/                          # 【2D 像素美术组 + 引擎联调组】精绘像素大地图与跑商货单
│   │   ├── grand_map.tscn
│   │   └── grand_map.gd
│   ├── town/                         # 【2D 像素美术组 + 剧情联调】全屏驻城视觉小说舞台
│   │   ├── town_stage.tscn
│   │   └── town_stage.gd
│   └── ui/                           # 【2D 像素美术组 + 引擎联调组】账本翻页 / 随身机 / 货单覆盖层
├── shaders/                          # 【3D 组 / 视觉组】pixel_dither.gdshader / map_weather.gdshader
├── assets/
│   ├── models/                       # 【3D 组 · GPT 6.3 Astra】四年代书桌 .glb 与独立道具 .glb
│   │   ├── desk_2000/                # 第一幕：2000 钨丝与绿皮书桌包
│   │   ├── desk_2008/                # 第二幕：2008 烈日租屋书桌包
│   │   ├── desk_2013/                # 第三幕：2013 商铺办公桌包
│   │   └── desk_2018/                # 第四幕：2018 雨夜极简桌包
│   ├── pixel/                        # 【2D 像素美术组】严格整数像素格 PNG（Nearest、零 Mipmap）
│   │   ├── map/                      # 像素中国山河底图、城镇地标、像素载具精灵
│   │   ├── items/                    # 16×16 / 24×24 / 32×32 彩色像素货品图标
│   │   ├── portraits/                # 128×160 高精像素半身立绘（透明底）
│   │   ├── towns/                    # 640×360 原型驻城像素背景（8–12 套区域×年代）
│   │   └── ui/                       # 实体货单、车票、印章、九宫格像素框体贴图
│   ├── fonts/                        # Fusion Pixel 12px 中文点阵字体 + OFL.txt
│   └── audio/                        # 翻纸、展图、按键滴声、雨声、环境底噪与时代配乐
├── data/
│   ├── towns-cn.json                 # 2,030 座真实中国城镇地理底库（与 public/data/towns-cn.json 同源）
│   └── scenarios/                    # 【剧情组写文案 + 引擎组校验入库】纯 JSON 8 大内容槽位
│       ├── _seed_minimal.json        # 最小 6 城验证剧本
│       └── cn_2000/                  # 《千禧之梦》中国篇 2000 切片及后续四幕
└── tests/
    ├── run_tests.gd                  # 无头自动化单测入口（退出码 0/1）
    └── capture_preview.gd            # 实机视口多状态自动截图脚本（落盘 .local-evidence/）
```

---

## 三、`3D_ASSET_SPEC v1.0`（供 3D 场景组 · GPT 6.3 Astra 严格遵循）

为确保外部 **GPT 6.3 Astra** 产出的 Blender Python（`bpy`）脚本或 `.glb` 模型可直接拖入 Godot 4 零修改运行，所有 3D 资产必须严守以下契约：

### 3.1 坐标系、尺度与桌面基准
- **单位与朝向**：`1 unit = 1 meter`，glTF 2.0 标准右手系 Y-up，玩家坐在 **`+Z`** 方向面向 **`-Z`** 看向书桌与窗外。
- **桌面绝对基准面**：书桌台面顶面必须精确对齐 **`Y = 0.000`**；桌面标准尺寸 **`1.60m (X) × 0.86m (Z)`**，中心位于 `(0.0, 0.0, 0.0)`。
- **低模面数预算**：单张完整时代书桌场景（含全部道具）控制在 **3,000 – 12,000 triangles**；轮廓清晰有手工倒角，禁止高模细分和光滑塑料感。

### 3.2 必须保留的固定节点名与相机锚点（四年代一致）

无论 `desk_2000.glb` 还是 `desk_2018.glb`，代码通过固定节点名绑定交互与运镜，**严禁随意改名**：

| 节点名（glTF Empty / Mesh） | 角色与默认位置参考 | 必需动画片段名（`AnimationPlayer`） |
| --- | --- | --- |
| `DeskEnvironment` | 桌体、背景墙、窗框、时代杂物（不可点或轻点反馈） | `ambient_idle`（可选） |
| `Prop_MapFolded` | 桌心折叠公路地图（默认 `X: 0.00, Z: 0.04`） | `map_idle`, `map_hover`, `unfold_map`, `fold_map` |
| `Prop_LedgerBook` | 桌左线装账本/皮面账册（默认 `X: -0.44, Z: 0.08`） | `ledger_idle`, `ledger_hover`, `open_ledger`, `flip_next`, `flip_prev`, `close_ledger` |
| `Prop_PhoneHandset` | 桌右随身机（2000 诺基亚直板 → 2018 全面屏，`X: 0.45, Z: 0.12`） | `phone_idle`, `phone_hover`, `pickup_phone`, `putdown_phone` |
| `Prop_DeskLamp` | 左后方台灯（`X: -0.52, Z: -0.26`），含发光灯泡子网格 `LampBulb` | `lamp_toggle`（可选） |
| `Prop_EnamelMug` | 右后方水杯/茶具（`X: 0.38, Z: -0.20`），附热气锚点 `Anchor_Steam` | — |
| `Cam_DeskIdle` | 默认坐姿俯视视角（约 `(0.0, 0.72, 0.78)` 看向 `(0.0, 0.02, -0.02)`，FOV `36°–42°`） | — |
| `Cam_MapFocus` | 展开地图正上方略斜俯拍锚点 | — |
| `Cam_LedgerFocus` | 翻开账本双页阅读特写锚点 | — |
| `Cam_PhoneFocus` | 拿起随身机正面阅读特写锚点 | — |

### 3.3 像素化 3D 贴图与动态 `SubViewport` 材质槽位
- **像素密度一致（Texel Density）**：相邻桌面道具统一在 **`64 px/m` – `128 px/m`**，严禁一个物体高清写实贴图、旁边物体低清像素贴图。
- **采样与材质**：所有贴图使用 2 的幂尺寸（`64×64` / `128×128` / `256×256`）无损 PNG，Godot 导入强制 **`Nearest` 过滤、关闭 Mipmap**；粗糙度（Roughness）木/纸类 `0.80–0.96`，塑料/搪瓷 `0.40–0.60`，严禁镜面金属感。
- **三个预留动态贴图材质名**（UV 铺满 `0..1`，供 Godot `SubViewport` 实时写入中文像素内容）：
  - `Mat_PhoneScreen`：随身机液晶屏（`96×128` 或 `120×160` 绿屏/彩屏实时渲染）
  - `Mat_LedgerLeftPage` & `Mat_LedgerRightPage`：账本展开后的左右双页（`220×280` 实时渲染中文点阵账目与五年纪事）
  - `Mat_MapPreview`：折叠地图正面与展开后的内页纹理槽

---

## 四、纯无头引擎平移对照表（供引擎开发组 · DeepSeek / Zcode）

原 `src/engine/` 12 个 TypeScript 模块与 129 条用例是已经过验证的算法正本。引擎组按以下一对一契约平移至 `godot/scripts/core/`：

| 原 TS 正本（`src/engine/`） | Godot 4 目标（`godot/scripts/core/`） | 核心不可变约束 |
| --- | --- | --- |
| `rng.ts` | `rng.gd` | 同类确定性种子算法，禁止调用全局未播种 `randf()` |
| `dslRunner.ts` | `dsl_runner.gd` | 完整支持 `ConditionSpec` / `EffectSpec`，零硬编码特例 |
| `calendar.ts` | `calendar.gd` | 终点收口不重复触发月结/换季/拜年；后期 NPC 依 `introYear` 幂等解锁 |
| `weather.ts` | `weather.gd` | 气候带 × 季节演进 + 商机/路险系数 |
| `market.ts` | `market.gd` | 零同城套利；未访（`fog`）城镇对外查询绝不泄价；生鲜归零移除 |
| `travel.ts` | `travel.gd` | haversine 测距、三层吞吐量、基建提速与途经节点 |
| `npcContacts.ts` | `npc_contacts.gd` | 隐性交情 4 档（UI 零透出数值）、每年差异化拜年短信不重复 |
| `life.ts` | `life.gd` | 100% 可选零强制；按揭先息后本、净值口径与原版一致 |
| `chronicle.ts` | `chronicle.gd` | 五年纪事按交情知晓度分级生成 |
| `storage.ts` | `storage.gd` | `SAVE_VERSION = 4`、版本校验前置、坏档优雅兜底 |
| `botRunner.ts` | `bot_runner.gd` | 20 组种子全程不碰 `lifeTracks` 仍稳定完赛 2000→2005 |
| `index.ts` | `game_engine.gd` | 纯命令分发门面 + 回调订阅机制，`extends RefCounted` |

---

## 五、全仓自动化门禁命令

1. **仓级静态纯度与安全门禁（全组必跑）**：
   ```powershell
   node scripts/check_repo.mjs
   ```
   校验项：`godot/scripts/core/` 零 Godot 节点树/剧本硬编码、`src/engine/` 纯净、`towns-cn.json`（≥2,000 城）、资产体积、零泄露凭证。
2. **像素资产防伪像素门禁（2D/3D 涉及贴图必跑）**：
   ```powershell
   python scripts/check_pixel_art.py
   ```
   校验 `godot/assets/pixel/` 下的 PNG 尺寸、体积与透明度/色数合规。
3. **Godot 4 无头自动化测试（涉及 `godot/` 代码/数据必跑）**：
   ```powershell
   & 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --headless --path godot res://tests/test_runner.tscn
   ```
4. **Godot 4 实机多状态截图验收（涉及 3D 书桌/地图/UI/Shader 必跑）**：
   ```powershell
   & 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --path godot -- --capture-preview
   ```
   自动输出 3D 书桌态、账本翻开态、精绘像素大地图态、随身机特写态至 `.local-evidence/godot-preview/`，由总控肉眼审图验收。
