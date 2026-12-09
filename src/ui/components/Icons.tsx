/**
 * 统一棕墨 1.5px 手账线描图标套件（木刻 / 钢笔旅行手账笔触）
 * - 全部 viewBox 0 0 24 24，stroke 跟随 currentColor，可整体染色
 * - 辅色仅以 currentColor + 低 fillOpacity 轻敷，不破坏单色着色
 * - 严禁系统原生 Emoji
 */
import type React from 'react';
import type { IconId } from '../contracts';

export interface GameIconProps {
  id: IconId;
  size?: number;
  className?: string;
  label?: string;
  strokeWidth?: number;
}

/** 淡墨敷色（约一成浓度） */
const WASH = { fill: 'currentColor', fillOpacity: 0.14, stroke: 'none' } as const;
/** 中墨敷色（用于小块重点） */
const TINT = { fill: 'currentColor', fillOpacity: 0.32, stroke: 'none' } as const;
/** 实心墨点 */
const INK = { fill: 'currentColor', stroke: 'none' } as const;

const ICON_PATHS: Record<IconId, React.ReactNode> = {
  /* ================= 剧本商品 / 载具 / 人物（加强手绘个性） ================= */
  seed_fruit_icon: (
    <>
      {/* 水蜜桃：带中缝的心形果身 + 枝梗 + 双叶 */}
      <path {...WASH} d="M12 8.6c-1.6-1.5-6.4-1.6-6.9 3.3-.4 4 2.9 7.8 6.9 8.3 4-.5 7.3-4.3 6.9-8.3-.5-4.9-5.3-4.8-6.9-3.3z" />
      <path d="M12 8.6c-1.6-1.5-6.4-1.6-6.9 3.3-.4 4 2.9 7.8 6.9 8.3 4-.5 7.3-4.3 6.9-8.3-.5-4.9-5.3-4.8-6.9-3.3z" />
      <path d="M12 8.6c-.9 2.6-.9 6.6.4 11.4" opacity={0.7} />
      <path d="M12 8.4c0-1.6.4-3 1.3-4.3" />
      <path {...TINT} d="M13.2 5.6c1.4-1.9 3.7-2.4 5.6-1.6-.9 2-3.2 3-5.6 1.6z" />
      <path d="M13.2 5.6c1.4-1.9 3.7-2.4 5.6-1.6-.9 2-3.2 3-5.6 1.6z" />
      <path d="M12.1 6.4c-1.1-1.4-2.9-1.8-4.4-1.2.7 1.5 2.5 2.2 4.4 1.2z" />
      <path d="M7.6 13.2c.3-1.2 1-2 2-2.4" opacity={0.55} />
    </>
  ),
  seed_craft_icon: (
    <>
      {/* 粗陶罐：外翻口沿 + 鼓腹 + 两道釉带 + 双耳 */}
      <path {...WASH} d="M8.6 7.2c-2.6 1.6-3.6 4.4-3.1 7.4.4 2.9 2.3 5.4 4.6 5.4h3.8c2.3 0 4.2-2.5 4.6-5.4.5-3-.5-5.8-3.1-7.4z" />
      <path d="M8.6 7.2c-2.6 1.6-3.6 4.4-3.1 7.4.4 2.9 2.3 5.4 4.6 5.4h3.8c2.3 0 4.2-2.5 4.6-5.4.5-3-.5-5.8-3.1-7.4" />
      <path d="M7.8 4h8.4M8.3 4c.2 1.3.3 2.3.3 3.2h6.8c0-.9.1-1.9.3-3.2" />
      <path {...TINT} d="M5.7 11.3h12.6l.2 1.6H5.5z" />
      <path d="M5.7 11.3h12.6M5.5 12.9h13" />
      <path d="M6.6 16.6h10.8" opacity={0.7} />
      <path d="M7.2 8.4c-1.5-.2-2.3.8-1.9 2" />
      <path d="M16.8 8.4c1.5-.2 2.3.8 1.9 2" />
      <path d="M9.5 18.2l.6-.6M13.4 18.4l.5-.5" opacity={0.5} />
    </>
  ),
  seed_tea_icon: (
    <>
      {/* 锡制茶叶罐 + 嫩芽一枝两叶 */}
      <path {...WASH} d="M5 9.5h9.2v9.8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z" />
      <path d="M5 9.5h9.2v9.8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z" />
      <path d="M4.4 7.3h10.4v2.2H4.4z" />
      <path d="M7.4 7.3V6.2h4.4v1.1" />
      <path d="M5 12.4h9.2M5 17.4h9.2" opacity={0.7} />
      <path {...TINT} d="M8 13.6h3.2v2.6H8z" />
      <path d="M8 13.6h3.2v2.6H8z" />
      <path d="M17.6 20.2c.2-4.4.7-8.2 1.2-11.6" />
      <path {...TINT} d="M18.8 8.6c-.6-2-.1-4 1.4-5.2.8 1.9.4 4.1-1.4 5.2z" />
      <path d="M18.8 8.6c-.6-2-.1-4 1.4-5.2.8 1.9.4 4.1-1.4 5.2z" />
      <path d="M18.2 12.6c-1.6-.4-2.6-1.8-2.6-3.4 1.6.2 2.7 1.6 2.6 3.4z" />
      <path d="M18 15.6c1.4-.2 2.4-1.2 2.6-2.6-1.4 0-2.5 1.1-2.6 2.6z" />
    </>
  ),
  veh_pack_icon: (
    <>
      {/* 老式编织挎包：斜挎带 + 翻盖 + 搭扣 + 编织纹 */}
      <path d="M8.2 9.6C8 6 9.8 3.5 12 3.5s4 2.5 3.8 6.1" />
      <path {...WASH} d="M5 10.4c0-.6.4-1 1-1h12c.6 0 1 .4 1 1l-.6 8.6a1.5 1.5 0 0 1-1.5 1.4H7.1A1.5 1.5 0 0 1 5.6 19z" />
      <path d="M5 10.4c0-.6.4-1 1-1h12c.6 0 1 .4 1 1l-.6 8.6a1.5 1.5 0 0 1-1.5 1.4H7.1A1.5 1.5 0 0 1 5.6 19z" />
      <path {...TINT} d="M5.2 9.6h13.6l-.4 4c-2 1.2-4.2 1.8-6.4 1.8s-4.4-.6-6.4-1.8z" />
      <path d="M5.2 9.6h13.6l-.4 4c-2 1.2-4.2 1.8-6.4 1.8s-4.4-.6-6.4-1.8" />
      <rect x="10.7" y="14.4" width="2.6" height="2.2" rx=".5" />
      <path d="M7.2 17.4l1 1M9.6 17.8l1 1M14.4 17.8l-1 1M16.8 17.4l-1 1" opacity={0.55} />
    </>
  ),
  veh_van_icon: (
    <>
      {/* 2000 年代国产面包车：方盒车身 + 斜前脸 + 侧滑门 + 双轮 */}
      <path {...WASH} d="M2.8 16.2V8.4c0-1 .8-1.8 1.8-1.8h10.2c.8 0 1.4.4 1.8 1l3.6 4.4c.5.6.9 1.4.9 2.2v2" />
      <path d="M2.8 16.2V8.4c0-1 .8-1.8 1.8-1.8h10.2c.8 0 1.4.4 1.8 1l3.6 4.4c.5.6.9 1.4.9 2.2v2h-1.6" />
      <path d="M2.8 16.2h2.4M9.4 16.2h6.2" />
      <path {...TINT} d="M15.4 8.4h.8l3 3.6h-3.8z" />
      <path d="M15.4 8.4h.8l3 3.6h-3.8z" />
      <path d="M5 8.6h3.6v3.4H5zM10.2 8.6h3.6v3.4h-3.6z" />
      <path d="M9.4 8.6v7.6" opacity={0.6} />
      <path d="M2.8 13.4h18" opacity={0.5} />
      <circle cx="7.3" cy="16.6" r="2" />
      <circle cx="17.6" cy="16.6" r="2" />
      <circle {...INK} cx="7.3" cy="16.6" r=".6" />
      <circle {...INK} cx="17.6" cy="16.6" r=".6" />
    </>
  ),
  icon_portrait_mentor: (
    <>
      {/* 老掌柜：圆章框 + 毡帽 + 慈眉 + 胡须 + 对襟立领 */}
      <circle cx="12" cy="12" r="10.2" />
      <circle cx="12" cy="12" r="9" opacity={0.35} />
      <path {...WASH} d="M5.6 18.8c1-2.6 3.5-4 6.4-4s5.4 1.4 6.4 4A9 9 0 0 1 5.6 18.8z" />
      <path d="M5.6 18.8c1-2.6 3.5-4 6.4-4s5.4 1.4 6.4 4" />
      <path d="M12 14.8v4.8M10.6 15.1l1.4 1.7 1.4-1.7" />
      <circle {...INK} cx="12" cy="17.8" r=".45" />
      <path d="M8.9 10.2c0 2.4 1.3 4.2 3.1 4.2s3.1-1.8 3.1-4.2" />
      <path {...TINT} d="M7.4 9.6c.4-2.4 2.3-3.9 4.6-3.9s4.2 1.5 4.6 3.9z" />
      <path d="M6.6 9.6h10.8M7.4 9.6c.4-2.4 2.3-3.9 4.6-3.9s4.2 1.5 4.6 3.9" />
      <path d="M10 11.2c.3-.2.6-.2.9 0M13.1 11.2c.3-.2.6-.2.9 0" />
      <path d="M10.3 13c.6.5 1.1.7 1.7.7s1.1-.2 1.7-.7" opacity={0.75} />
    </>
  ),
  icon_portrait_guest: (
    <>
      {/* 年轻行脚客：圆章框 + 碎发 + 背包带 + 圆领 */}
      <circle cx="12" cy="12" r="10.2" />
      <circle cx="12" cy="12" r="9" opacity={0.35} />
      <path {...WASH} d="M5.6 18.8c1-2.5 3.5-3.9 6.4-3.9s5.4 1.4 6.4 3.9A9 9 0 0 1 5.6 18.8z" />
      <path d="M5.6 18.8c1-2.5 3.5-3.9 6.4-3.9s5.4 1.4 6.4 3.9" />
      <path d="M10.4 15.1c.4.8 1 1.2 1.6 1.2s1.2-.4 1.6-1.2" />
      <path d="M8.2 16.2l.9 3.4M15.8 16.2l-.9 3.4" opacity={0.75} />
      <ellipse cx="12" cy="10.6" rx="3.1" ry="3.6" />
      <path {...TINT} d="M8.9 10c-.3-2.6 1.1-4.2 3.1-4.2 2.3 0 3.6 1.6 3.2 4-.9-.4-1.6-1.1-2-1.9-1 1.1-2.6 1.8-4.3 2.1z" />
      <path d="M8.9 10c-.3-2.6 1.1-4.2 3.1-4.2 2.3 0 3.6 1.6 3.2 4-.9-.4-1.6-1.1-2-1.9-1 1.1-2.6 1.8-4.3 2.1" />
      <circle {...INK} cx="10.8" cy="11" r=".45" />
      <circle {...INK} cx="13.2" cy="11" r=".45" />
      <path d="M11.2 12.8c.5.3 1.1.3 1.6 0" opacity={0.75} />
    </>
  ),

  /* ================= 地图与情报 ================= */
  map_pin: (
    <>
      <path {...WASH} d="M12 21s-6.2-6.1-6.2-11a6.2 6.2 0 0 1 12.4 0c0 4.9-6.2 11-6.2 11z" />
      <path d="M12 21s-6.2-6.1-6.2-11a6.2 6.2 0 0 1 12.4 0c0 4.9-6.2 11-6.2 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  fog: (
    <>
      <path d="M4 8.5h10.5M7 12h13M3.5 15.5h11M8.5 19h9" />
      <path d="M17 8.5h2.5M17.5 15.5h2" opacity={0.55} />
      <path d="M5 5h6" opacity={0.4} />
    </>
  ),
  rumor: (
    <>
      <path {...WASH} d="M4 6.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-6.5L7 19.8V16H6a2 2 0 0 1-2-2z" />
      <path d="M4 6.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-6.5L7 19.8V16H6a2 2 0 0 1-2-2z" strokeDasharray="2.6 1.8" />
      <circle {...INK} cx="8.5" cy="10.3" r=".9" />
      <circle {...INK} cx="12" cy="10.3" r=".9" />
      <circle {...INK} cx="15.5" cy="10.3" r=".9" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path {...TINT} d="M12 5.6l1.9 6.4h-3.8z" />
      <path d="M12 5.6l1.9 6.4L12 18.4 10.1 12z" />
      <path d="M10.1 12h3.8" />
      <path d="M12 2.2v1.2M12 20.6v1.2M2.2 12h1.2M20.6 12h1.2" />
    </>
  ),
  calendar: (
    <>
      <rect {...WASH} x="4" y="5.5" width="16" height="14.5" rx="1.6" />
      <rect x="4" y="5.5" width="16" height="14.5" rx="1.6" />
      <path d="M4 9.8h16M8.4 3.6v3.6M15.6 3.6v3.6" />
      <path d="M8 13.4h1.6M11.2 13.4h1.6M14.4 13.4h1.6M8 16.6h1.6M11.2 16.6h1.6" />
    </>
  ),
  route: (
    <>
      <circle cx="6" cy="18" r="2" />
      <path {...TINT} d="M18 3.6a3 3 0 0 1 3 3c0 2.1-3 4.9-3 4.9s-3-2.8-3-4.9a3 3 0 0 1 3-3z" />
      <path d="M18 3.6a3 3 0 0 1 3 3c0 2.1-3 4.9-3 4.9s-3-2.8-3-4.9a3 3 0 0 1 3-3z" />
      <path d="M8 18h6.5a3 3 0 0 0 0-6h-5a3 3 0 0 1 0-6H13" strokeDasharray="2.2 2" />
    </>
  ),
  chronicle: (
    <>
      {/* 线装纪事册 */}
      <path {...WASH} d="M5 4h12.5a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-1.5 1.5H5z" />
      <path d="M5 4h12.5a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-1.5 1.5H5z" />
      <path d="M7.6 4v16" />
      <path d="M5 7h2.6M5 10.4h2.6M5 13.6h2.6M5 17h2.6" />
      <rect {...TINT} x="11" y="6.6" width="4.6" height="7" />
      <rect x="11" y="6.6" width="4.6" height="7" />
      <path d="M12.3 8.6h2M12.3 10.6h2" opacity={0.7} />
    </>
  ),

  /* ================= 天气 ================= */
  weather_sun: (
    <>
      <circle {...TINT} cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
    </>
  ),
  weather_rain: (
    <>
      <path {...WASH} d="M7 14.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.4A3.4 3.4 0 0 1 17 14.5z" />
      <path d="M7 14.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.4A3.4 3.4 0 0 1 17 14.5z" />
      <path d="M8 17.2l-.8 2.2M12 17.2l-.8 2.2M16 17.2l-.8 2.2" />
    </>
  ),
  weather_storm: (
    <>
      <path {...WASH} d="M7 13.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.4A3.4 3.4 0 0 1 17 13.5z" />
      <path d="M7 13.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.4A3.4 3.4 0 0 1 17 13.5" />
      <path {...TINT} d="M12.6 12.2l-2.8 4.4h2.6l-1.4 4.4 4-5.6h-2.6l1.6-3.2z" />
      <path d="M12.6 12.2l-2.8 4.4h2.6l-1.4 4.4 4-5.6h-2.6l1.6-3.2z" />
    </>
  ),
  weather_snow: (
    <>
      <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" />
      <path d="M10 4.6L12 6l2-1.4M10 19.4L12 18l2 1.4M4.6 10.2l2.2-.7-.4-2.4M19.4 13.8l-2.2.7.4 2.4M4.6 13.8l2.2.7-.4 2.4M19.4 10.2l-2.2-.7.4-2.4" />
    </>
  ),
  weather_wind: (
    <>
      <path d="M3 9h11a2.6 2.6 0 1 0-2.6-2.6" />
      <path d="M3 13.2h15a2.8 2.8 0 1 1-2.8 2.8" />
      <path d="M5 17.2h5" opacity={0.6} />
    </>
  ),

  /* ================= 交易 ================= */
  cargo: (
    <>
      <path {...WASH} d="M12 3.2l8 4.2v9.2l-8 4.2-8-4.2V7.4z" />
      <path d="M12 3.2l8 4.2v9.2l-8 4.2-8-4.2V7.4z" />
      <path d="M4 7.4l8 4.2 8-4.2M12 11.6v9.2" />
      <path d="M8 5.3l8 4.2v3" opacity={0.7} />
    </>
  ),
  coin: (
    <>
      {/* 方孔铜钱 */}
      <circle {...WASH} cx="12" cy="12" r="8.4" />
      <circle cx="12" cy="12" r="8.4" />
      <circle cx="12" cy="12" r="6.6" opacity={0.45} />
      <rect x="9.6" y="9.6" width="4.8" height="4.8" />
      <path d="M12 4.6v2.2M12 17.2v2.2M4.6 12h2.2M17.2 12h2.2" opacity={0.6} />
    </>
  ),
  scale: (
    <>
      {/* 杆秤 / 天平 */}
      <path d="M12 4v15.5M8 20h8M4.6 7.4h14.8" />
      <circle cx="12" cy="4" r=".9" />
      <path d="M6.2 7.4L3.4 13.4h5.6zM17.8 7.4l-2.8 6h5.6z" />
      <path {...TINT} d="M3.4 13.4h5.6a2.8 2.8 0 0 1-5.6 0zM15 13.4h5.6a2.8 2.8 0 0 1-5.6 0z" />
      <path d="M3.4 13.4a2.8 2.8 0 0 0 5.6 0M15 13.4a2.8 2.8 0 0 0 5.6 0" />
    </>
  ),

  /* ================= 随身机 ================= */
  phone: (
    <>
      {/* 直板机：短天线 + 小屏 + 按键 */}
      <path d="M14.6 2.6v2.2" />
      <rect {...WASH} x="7" y="4.8" width="10" height="16.6" rx="2.2" />
      <rect x="7" y="4.8" width="10" height="16.6" rx="2.2" />
      <rect {...TINT} x="8.8" y="6.8" width="6.4" height="5" rx=".6" />
      <rect x="8.8" y="6.8" width="6.4" height="5" rx=".6" />
      <circle {...INK} cx="9.8" cy="14.6" r=".55" />
      <circle {...INK} cx="12" cy="14.6" r=".55" />
      <circle {...INK} cx="14.2" cy="14.6" r=".55" />
      <circle {...INK} cx="9.8" cy="16.8" r=".55" />
      <circle {...INK} cx="12" cy="16.8" r=".55" />
      <circle {...INK} cx="14.2" cy="16.8" r=".55" />
      <path d="M10.6 19.2h2.8" />
    </>
  ),
  signal: (
    <>
      <rect {...INK} x="3.6" y="16" width="2.6" height="4" rx=".4" />
      <rect {...INK} x="8.2" y="12.4" width="2.6" height="7.6" rx=".4" />
      <rect x="12.8" y="8.6" width="2.6" height="11.4" rx=".4" />
      <rect x="17.4" y="4.6" width="2.6" height="15.4" rx=".4" />
    </>
  ),
  battery: (
    <>
      <rect x="2.8" y="7.6" width="16.4" height="8.8" rx="1.4" />
      <path d="M21.2 10.4v3.2" />
      <rect {...INK} x="4.8" y="9.6" width="3" height="4.8" rx=".3" />
      <rect {...INK} x="8.8" y="9.6" width="3" height="4.8" rx=".3" />
      <rect {...INK} x="12.8" y="9.6" width="3" height="4.8" rx=".3" />
    </>
  ),
  mail: (
    <>
      <rect {...WASH} x="3.2" y="5.8" width="17.6" height="12.4" rx="1.4" />
      <rect x="3.2" y="5.8" width="17.6" height="12.4" rx="1.4" />
      <path d="M3.8 6.6l8.2 6.2 8.2-6.2" />
      <path d="M3.8 17.4l6-5M20.2 17.4l-6-5" opacity={0.55} />
    </>
  ),
  stamp: (
    <>
      {/* 方形朱印 */}
      <rect {...WASH} x="4.4" y="4.4" width="15.2" height="15.2" rx="1.2" />
      <rect x="4.4" y="4.4" width="15.2" height="15.2" rx="1.2" />
      <rect x="6.8" y="6.8" width="10.4" height="10.4" opacity={0.55} />
      <path d="M12 6.8v10.4M6.8 12h10.4" />
      <path d="M9 9.2h1M14 14.8h1" opacity={0.7} />
    </>
  ),

  /* ================= 人生 / 载具 ================= */
  home: (
    <>
      <path {...WASH} d="M5.4 10.4V20h13.2v-9.6L12 4.8z" />
      <path d="M3.4 11.8L12 4.2l8.6 7.6M5.4 10.4V20h13.2v-9.6" />
      <path d="M10 20v-5.4h4V20" />
      <path d="M16 6.6V4.6h1.8v3.6" />
    </>
  ),
  car: (
    <>
      <path {...WASH} d="M3.4 16v-3.2c0-.8.5-1.4 1.2-1.6l1.6-.4 2-3.6c.3-.6 1-1 1.7-1h4.4c.7 0 1.3.3 1.7.9l2.4 3.7 1.6.4c.7.2 1.2.8 1.2 1.6V16z" />
      <path d="M3.4 16v-3.2c0-.8.5-1.4 1.2-1.6l1.6-.4 2-3.6c.3-.6 1-1 1.7-1h4.4c.7 0 1.3.3 1.7.9l2.4 3.7 1.6.4c.7.2 1.2.8 1.2 1.6V16h-1.8M3.4 16h1.8M9.6 16h4.8" />
      <path d="M6.2 10.8h12M12 6.2v4.6" opacity={0.65} />
      <circle cx="7.4" cy="16.4" r="1.9" />
      <circle cx="16.6" cy="16.4" r="1.9" />
    </>
  ),
  heart: (
    <>
      <path {...TINT} d="M12 19.6s-7.6-4.5-7.6-10a4.2 4.2 0 0 1 7.6-2.5 4.2 4.2 0 0 1 7.6 2.5c0 5.5-7.6 10-7.6 10z" />
      <path d="M12 19.6s-7.6-4.5-7.6-10a4.2 4.2 0 0 1 7.6-2.5 4.2 4.2 0 0 1 7.6 2.5c0 5.5-7.6 10-7.6 10z" />
    </>
  ),
  user: (
    <>
      <circle {...WASH} cx="12" cy="8.4" r="3.8" />
      <circle cx="12" cy="8.4" r="3.8" />
      <path d="M4.8 20c.6-3.8 3.6-6 7.2-6s6.6 2.2 7.2 6" />
    </>
  ),
  shield: (
    <>
      <path {...WASH} d="M12 3.2l7.2 2.8v5.4c0 4.4-3 8-7.2 9.4-4.2-1.4-7.2-5-7.2-9.4V6z" />
      <path d="M12 3.2l7.2 2.8v5.4c0 4.4-3 8-7.2 9.4-4.2-1.4-7.2-5-7.2-9.4V6z" />
      <path d="M8.8 12l2.2 2.2 4.2-4.4" />
    </>
  ),

  /* ================= 系统控件 ================= */
  sound_on: (
    <>
      <path {...WASH} d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4z" />
      <path d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4z" />
      <path d="M15.4 9.2a4 4 0 0 1 0 5.6M17.8 6.8a7.4 7.4 0 0 1 0 10.4" />
    </>
  ),
  sound_off: (
    <>
      <path {...WASH} d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4z" />
      <path d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4z" />
      <path d="M15.6 9.6l4.8 4.8M20.4 9.6l-4.8 4.8" />
    </>
  ),
  fast_forward: (
    <>
      <path {...TINT} d="M3.6 6.4l7.6 5.6-7.6 5.6zM12 6.4l7.6 5.6-7.6 5.6z" />
      <path d="M3.6 6.4l7.6 5.6-7.6 5.6zM12 6.4l7.6 5.6-7.6 5.6z" />
    </>
  ),
  skip: (
    <>
      <path {...TINT} d="M5 6l9 6-9 6z" />
      <path d="M5 6l9 6-9 6z" />
      <path d="M18.4 5.6v12.8" />
    </>
  ),
  reset: (
    <>
      <path d="M4.6 12a7.4 7.4 0 1 0 2.2-5.2" />
      <path d="M4.4 3.8v4.4h4.4" />
    </>
  ),
  close: <path d="M6.2 6.2l11.6 11.6M17.8 6.2L6.2 17.8" />,
  check: <path d="M4.8 12.6l4.6 4.6 9.8-10.2" />,
  warn: (
    <>
      <path {...WASH} d="M12 3.8l9 15.6H3z" />
      <path d="M12 3.8l9 15.6H3z" />
      <path d="M12 9.6v4.6" />
      <circle {...INK} cx="12" cy="16.9" r=".95" />
    </>
  ),
  arrow_right: <path d="M4.4 12h15M13.6 6.2l5.8 5.8-5.8 5.8" />,
  chevron_up: <path d="M6 15l6-6 6 6" />,
  chevron_down: <path d="M6 9l6 6 6-6" />,
  clock: (
    <>
      <circle {...WASH} cx="12" cy="12" r="8.6" />
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7v5.2l3.4 2" />
    </>
  ),
  spark: (
    <>
      <path {...TINT} d="M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8z" />
      <path d="M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8z" />
      <path d="M18.6 17.4v3M17.1 18.9h3" opacity={0.7} />
    </>
  ),
  search: (
    <>
      <circle {...WASH} cx="10.6" cy="10.6" r="6" />
      <circle cx="10.6" cy="10.6" r="6" />
      <path d="M15 15l5.2 5.2" />
    </>
  ),
  menu: <path d="M4.4 7h15.2M4.4 12h15.2M4.4 17h10" />,
};

export const ICON_IDS: readonly IconId[] = Object.freeze(Object.keys(ICON_PATHS) as IconId[]);

export const GameIcon: React.FC<GameIconProps> = ({ id, size = 20, className, label, strokeWidth = 1.5 }) => {
  const content = ICON_PATHS[id] ?? ICON_PATHS.stamp;
  const a11y = label
    ? { role: 'img' as const, 'aria-label': label }
    : { 'aria-hidden': true as const, focusable: 'false' as const };
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `mtr-icon ${className}` : 'mtr-icon'}
      data-icon={id}
      {...a11y}
    >
      {label ? <title>{label}</title> : null}
      {content}
    </svg>
  );
};

export default GameIcon;
