import type { ClimateZoneId, SeasonId } from '../types/dsl';
import type { ScenarioPack, WeatherDef } from '../types/scenario';
import type { GameState } from '../types/state';
import { pickWeighted } from './rng';

export const CLIMATE_ZONE_IDS: readonly ClimateZoneId[] = [
  'south_coast',
  'jiangnan',
  'north_plain',
  'northeast',
  'southwest',
  'northwest',
] as const;

export function getWeatherDef(pack: ScenarioPack, weatherId: string): WeatherDef | undefined {
  return pack.weather.weathers.find((weather) => weather.id === weatherId);
}

/**
 * 按 6 大气候带重掷当季天气并写入 state.activeWeatherByZone。
 * 每次抽取只消耗 state.rngState；矩阵缺失或权重全非正时回退 defaultWeatherId。
 */
export function rollAllZoneWeather(pack: ScenarioPack, season: SeasonId, state: GameState): void {
  for (const zone of CLIMATE_ZONE_IDS) {
    const entry = pack.weather.climateSeasonMatrix.find(
      (item) => item.climateZone === zone && item.season === season
    );
    let weatherId = pack.weather.defaultWeatherId;
    if (entry) {
      const weights = Object.entries(entry.weights)
        .filter(([, weight]) => Number.isFinite(weight) && weight > 0)
        .map(([id, weight]) => ({ item: id, weight }));
      if (weights.length > 0) {
        weatherId = pickWeighted(state, weights);
      }
    }
    state.activeWeatherByZone[zone] = weatherId;
  }
}

/** 查询某城所在气候带当前天气定义 */
export function getTownWeather(
  pack: ScenarioPack,
  state: GameState,
  climateZone: ClimateZoneId
): WeatherDef {
  const weatherId = state.activeWeatherByZone[climateZone] ?? pack.weather.defaultWeatherId;
  return getWeatherDef(pack, weatherId) ?? pack.weather.weathers[0];
}

export function getBeltClimateZone(pack: ScenarioPack, beltId: string): ClimateZoneId {
  const belt = pack.belts.find((item) => item.id === beltId);
  return belt?.defaultClimateZone ?? 'jiangnan';
}

export function getTownWeatherId(state: GameState, climateZone: ClimateZoneId): string {
  return state.activeWeatherByZone[climateZone] ?? '';
}
