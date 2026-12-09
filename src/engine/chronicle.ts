import type { EraActDef, ScenarioPack } from '../types/scenario';
import type { ActSummaryRecord, GameState, NpcActRetrospective } from '../types/state';
import { computeNetWorth } from './market';
import { computeTrustTier } from './npcContacts';

function buildNpcRetrospectives(
  pack: ScenarioPack,
  state: GameState,
  act: EraActDef
): NpcActRetrospective[] {
  const result: NpcActRetrospective[] = [];
  for (const npc of pack.npcs) {
    if (npc.introYear > act.endYear) continue;
    const entries = npc.chronicleByAct.filter((entry) => entry.actId === act.id);
    if (entries.length === 0) continue;
    const flagged = entries.find(
      (entry) => entry.requiredFlag !== undefined && state.storyFlags[entry.requiredFlag] === true
    );
    const fallback = entries.find((entry) => entry.requiredFlag === undefined);
    const chosen = flagged ?? fallback;
    if (!chosen) continue;
    const contact = state.npcContacts[npc.id];
    const tier = computeTrustTier(contact?.trustScore ?? 0, pack.economy.trustThresholds);
    result.push({
      npcId: npc.id,
      nameZh: npc.nameZh,
      archetypeLabelZh: npc.archetypeLabelZh,
      summaryZh: chosen.byTrustTier[tier],
    });
  }
  return result;
}

/** 只有玩家真实购买/成家时才写摘要；未触碰支线保持空数组 */
function buildLifeSnapshots(pack: ScenarioPack, state: GameState): string[] {
  const snapshots: string[] = [];
  for (const housing of state.life.ownedHousing) {
    const option = pack.lifeTracks.housingOptions.find((item) => item.id === housing.optionId);
    const town = pack.townsGeo.find((item) => item.id === housing.townId);
    if (option && town) snapshots.push(`在${town.nameZh}安下了${option.nameZh}`);
  }
  for (const carId of state.life.ownedCarIds) {
    const car = pack.lifeTracks.personalCars.find((item) => item.id === carId);
    if (car) snapshots.push(`开上了${car.nameZh}`);
  }
  if (state.life.partnerStatus === 'married') {
    snapshots.push('与伴侣成了家');
  }
  if (state.life.childCount > 0) {
    snapshots.push(`家中已有${state.life.childCount}个孩子`);
  }
  return snapshots;
}

/** 五年纪事：幕末按隐性交情档位与命运旗标生成，不剧透数值 */
export function buildActSummary(
  pack: ScenarioPack,
  state: GameState,
  act: EraActDef
): ActSummaryRecord {
  return {
    actId: act.id,
    titleZh: act.titleZh,
    startYear: act.startYear,
    endYear: act.endYear,
    startCash: state.actStartCash,
    endCash: state.cash,
    endNetWorth: computeNetWorth(pack, state),
    totalTrips: state.stats.totalTrips,
    totalDistanceKm: state.stats.totalDistanceKm,
    bestTradeProfit: state.stats.bestTradeProfit,
    bestTradeLabelZh: state.stats.bestTradeLabelZh,
    currentVehicleId: state.vehicleId,
    macroHeadlinesZh: [...act.macroHeadlineZh],
    reviewPromptZh: act.summaryReviewPromptZh,
    highlights: state.chronicle.filter((entry) => entry.actId === act.id),
    npcRetrospectives: buildNpcRetrospectives(pack, state, act),
    lifeSnapshotsZh: buildLifeSnapshots(pack, state),
  };
}
