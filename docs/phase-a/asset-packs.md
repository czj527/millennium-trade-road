# 像素美术素材包调研与接入指南（阶段 A / B 选型参考）

> 目标：解决纯代码 `fillRect` 的细节上限问题，筛选无“AI 立绘味”、可直接商用且适合《千禧淘金路》“海湾现代都市 + 2.5D 沙盘地图 + 2D 横版公路挂机 + 现代像素 HUD”的现成素材包。价格与许可均为 itch.io / Kenney 公开页核实信息，购买前请以商品页最新条款为准。

---

## 一、推荐组合方案（按场景拆分）

由于我们的画面分为 **三大块**——① 主舞台 2.5D 海湾地图、② 底栏 2D 横版路途、③ 像素 HUD / 小屋——很难靠单一素材包全包，建议按区域组合，且优先选同为 16×16 / 32×32 精度的现代清新色系，避免画风割裂。

### 1. 主地图（2.5D 微缩城市 / 公路 / 车辆）候选

| 素材包 | 作者 / 平台 | 参考价 | 规格与内容 | 客观评价（优缺点） |
| --- | --- | --- | --- | --- |
| **Gridwright Isometric City** | Gridwright (itch.io) | **\$9.99** | 32×32 现代等距城市（~321 件）：可拼接公路、多尺寸现代建筑、**自带昼夜双套贴图**、车辆 | **地图最契合**：自带白昼+夜间建筑贴图，与我们的四时段光影系统几乎无缝衔接；缺点是偏纯城建网格，海岸悬崖与跨海大桥需我们继续用自研 2.5D 地形层配合。 |
| **Metro Blocks – HD Isometric Modern City Tileset** | dotplays (itch.io) | **免费基础版 / \$7.99 LITE** | 高精等距现代城市图块：住宅/商业/工业区建筑、**建造阶段图**、自动拼公路、车辆 | **极适合“资产成长可视化”**：自带工地→建成的升级阶段贴图，刚好契合工坊/调度中心扩张；免费基础版可以先拉进原型试水再决定是否付费。 |
| **Modern Exteriors – RPG Tileset** | LimeZu (itch.io) | **\$5.00**（常折至 \$2.50） | 16×16（含 32/48 导出）超大现代都市室外图块：商业街、海滨、街道、车辆、树木、建筑 | **性价比之王**：画风极其干净明快（与我们现在的晴昼海湾最接近），社区生态成熟；缺点是 3/4 顶视角而非纯等距，用在地图上偏“开罗/星露谷小镇”风格而非纯斜 45° 沙盘。 |
| **RPG Urban Kit / Pixel Vehicle Pack** | Kenney (`kenney.nl`) | **\$0（CC0 免费可商用）** | 480+ 城市/道路/车辆/小人像素图块，无署名要求 | **零成本快速验证管线**：精度偏简练可爱，不适合直接当最终卖相，但非常适合我们免费测试 PNG Tilemap 接入、光影叠加与昼夜混合效果。 |

### 2. 底栏 2D 横版商路（视差背景 + 现代街景 + 车辆）候选

| 素材包 | 作者 / 平台 | 参考价 | 规格与内容 | 客观评价（优缺点） |
| --- | --- | --- | --- | --- |
| **Pixel Town – Parallax Pixel Art Background** | Digital Moons (itch.io) | **\$4.90** | 2D 横版多层视差现代商业街背景，**自带 Day（白天）与 Sunset（黄昏）等时段**与屋顶层次 | **底栏最省心**：直接就是横版视差分层 PNG，放进 `world.ts` 的远/中景层立刻消除“代码矩形积木感”；需额外自画或定制跨海大桥与主角电三轮。 |
| **Modern City Streets / Urban Streets City** | Bubbabba / Pozac (itch.io) | 约 \$5–\$12 | 32×32 横版商业门面、路灯、招牌、街道道具 | **细节密度高**：适合把 4 座城市的骑楼/夜市/玻璃湾做出高密度门面差异；需要统一重调色板避免不同作者配色冲突。 |
| **MODERN TRANSPORT — 27 Pixel Art Cars, Buses & Trucks** | Elaia Studio (itch.io) | 约 \$4–\$8 | 27 种现代轿车/公交/货车（含昼夜版与轮子转动帧） | 适合直接补全我们中后期多载具与背景社会车流，但电三轮与“阿淘”主角依然建议自绘精修（因为这是游戏最具辨识度的记忆点）。 |

### 3. 像素 UI 框与后期个人小屋（阶段 B 预留）

| 素材包 | 作者 / 平台 | 参考价 | 规格与内容 | 客观评价 |
| --- | --- | --- | --- | --- |
| **Modern User Interface** | LimeZu (itch.io) | 约 \$3–\$5 | 16/32/48px 现代像素窗口 9-slice 框、按钮、商店/背包图标、头像生成器 | 若你最终拍板走 **「精致现代像素 HUD」** 路线，这套与 `Modern Exteriors` / `Modern Interiors`（阶段 B 个人小屋！）天然同一作者、100% 统一画风。 |
| **Modern Interiors** | LimeZu (itch.io) | 约 \$5 | 海量现代室内家具/办公桌/电脑/植物/人物生成器 | 阶段 B“2D 侧视/3/4 个人空间装修”的最强现成资产库，且完全无 AI 味。 |

---

## 二、我的客观采购建议（先试后买，总预算可控在 \$20 以内）

1. **不要一开始就大批量买素材。** 先从 **免费版 `Metro Blocks` 基础包** 或 **Kenney `RPG Urban Kit` (CC0)** 挑 3–5 张建筑与车辆 PNG 丢进原型，验证“手绘像素 PNG + 我们自研的 4 时段光影/水面倒影/夜灯锥”混在一起是不是你想要的“开了光影的精致像素”。
2. 如果你验收后确认走 **像素 HUD + 高精像素资产**，性价比最高的正式组合是：
   - **主地图**：`Gridwright Isometric City`（\$9.99，自带昼夜）或 `LimeZu Modern Exteriors`（\$5.00，明亮清爽，且和阶段 B 小屋 `Modern Interiors` 同画风）；
   - **底栏横版街景**：`Digital Moons – Pixel Town Parallax`（\$4.90）做街景底子 + 定制精修主角阿淘与 3 级货车；
   - **像素 UI（如选像素 HUD 路线）**：`LimeZu Modern User Interface`（约 \$3–\$5）。

---

## 三、已预埋的零侵入接入管线（`src/render/assetPack.ts`）

项目已新增 [assetPack.ts](file:///d:/millennium-trade-road/src/render/assetPack.ts)（已通过 10 项单元测试）：
- 无外部素材时**完全静默回退**到当前精细程序绘制，不报错、不阻塞；
- 将任意购买或免费下载的 PNG 精灵表放入 `public/assets/pack/` 并提供 `manifest.json`（格式如下），启动时自动加载并支持逐项替换 `vehicles.*`、`cities.*`、`factory`、`goods.*`：

```json
{
  "name": "custom-bay-pack",
  "license": "Commercial / CC0",
  "tileSize": 32,
  "sheets": {
    "vehicles": "vehicles.png",
    "cities": "cities.png"
  },
  "sprites": {
    "vehicles.trike": { "sheet": "vehicles", "x": 0, "y": 0, "w": 64, "h": 40, "anchorX": 32, "anchorY": 40 },
    "cities.glass": { "sheet": "cities", "x": 0, "y": 0, "w": 64, "h": 64, "anchorX": 32, "anchorY": 56 }
  }
}
```
