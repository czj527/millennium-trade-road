/**
 * 表现层视觉资源映射（柔和水彩图志 v2.0）。
 *
 * - 纯前端呈现辅助，零引擎逻辑耦合，不修改冻结 `ScenarioPack` 契约。
 * - 当剧本已提供真实资产路径（如 `/assets/portraits/qiang_2000.webp`）时优先直出；
 *   在种子包阶段则为主要人物与文学对话舞台提供同风格的柔和水彩占位画幅。
 */

export interface ScenePlateMeta {
  src: string;
  altZh: string;
  captionZh: string;
}

const ASSET_PATH_PATTERN = /(?:^\/|^assets\/|\.(?:webp|svg|png|jpe?g|gif)$)/i;

export function getEraScenePlate(year: number): ScenePlateMeta {
  if (year <= 2005) {
    return {
      src: '/assets/scenes/era-2000-dusk.webp',
      altZh: '2000 年前后县城长途汽车站雨后黄昏柔和水彩场景',
      captionZh: '钨丝与绿皮 · 站前雨后',
    };
  }
  if (year <= 2013) {
    return {
      src: '/assets/scenes/era-2008-summer.webp',
      altZh: '2008 年前后夏日扩建国道与蓝铁皮围挡柔和水彩场景',
      captionZh: '烈日与脚手架 · 国道热风',
    };
  }
  return {
    src: '/assets/scenes/era-2018-rain.webp',
    altZh: '2018 年前后雨天高铁站玻璃幕墙与旅人背影柔和水彩场景',
    captionZh: '灰白玻璃与回望 · 雨落站台',
  };
}

export function resolvePortraitImage(
  portraitRaw: string | undefined,
  allowPlaceholder: boolean
): string | null {
  if (portraitRaw && ASSET_PATH_PATTERN.test(portraitRaw.trim())) {
    const clean = portraitRaw.trim();
    return clean.startsWith('/') ? clean : `/${clean}`;
  }
  if (allowPlaceholder) {
    return '/assets/portraits/merchant-2000.webp';
  }
  return null;
}
