/**
 * Content Linter：ARCH-001 第五节 10 条内容门禁（RULE-01 ~ RULE-10）。
 *
 * - 供测试与 CI 调用：`lintScenarioPack(pack, opts?)`
 * - 也可直接执行：`tsx scripts/lint_content.ts`
 *   默认校验 registry 中全部剧本（当前仅 _seed-minimal），附 botSeeds: [1, 2, 3, 4, 5]。
 *   有任意 error 时以非零退出码结束。
 */

import {
  CLICHE_CATEGORY_LABEL_ZH,
  scanAiCliches,
} from '../src/content/aiClicheWordlist';
import { listScenarios } from '../src/content/registry';
import { runHeadlessBot } from '../src/engine/botRunner';
import { GameEngine } from '../src/engine/index';
import {
  computeCommodityEconomics,
  isCommodityOnShelf,
} from '../src/engine/market';
import { createInitialState } from '../src/engine/storage';
import type { ConditionSpec, EffectSpec, TrustTier } from '../src/types/dsl';
import type { GameEventDef, ScenarioPack } from '../src/types/scenario';
import type { ContentLintIssue, ContentLintResult } from '../src/types/state';

/** DSL 模板变量白名单（BRIEF §4.7，仅这 7 个） */
export const TEMPLATE_VARIABLE_WHITELIST: readonly string[] = [
  'playerName',
  'homeTown',
  'currentTown',
  'year',
  'month',
  'vehicle.nameZh',
  'vehicle.capacityKg',
] as const;

const TEMPLATE_VAR_SET = new Set(TEMPLATE_VARIABLE_WHITELIST);
const TRUST_TIERS: readonly TrustTier[] = ['stranger', 'acquaintance', 'trusted', 'sworn'];
const SYSTEM_SENDER_ID = 'system_press';
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

export interface ContentLintOptions {
  botSeeds?: number[];
}

interface LintSink {
  errors: ContentLintIssue[];
  warnings: ContentLintIssue[];
}

function reportError(sink: LintSink, ruleId: string, message: string, path?: string): void {
  sink.errors.push({
    ruleId,
    severity: 'error',
    message,
    ...(path ? { path } : {}),
  });
}

function reportWarning(sink: LintSink, ruleId: string, message: string, path?: string): void {
  sink.warnings.push({
    ruleId,
    severity: 'warning',
    message,
    ...(path ? { path } : {}),
  });
}

function buildIdSet(ids: readonly string[]): Set<string> {
  return new Set(ids);
}

function assertRef(
  sink: LintSink,
  ids: Set<string>,
  id: string | undefined,
  kindZh: string,
  path: string
): void {
  if (id === undefined) return;
  if (!ids.has(id)) {
    reportError(sink, 'RULE-01', `${kindZh} 引用不存在：${id}`, path);
  }
}

/** 图标字段允许两种合法形态：validIconSvgIds 内的图标 ID，或含 / 的静态资源路径 */
function isIconIdOrAssetPath(iconIds: Set<string>, value: string): boolean {
  return iconIds.has(value) || value.includes('/') || /\.(webp|svg|png|jpg|jpeg)$/i.test(value);
}

function assertIconIdOrAssetPath(
  sink: LintSink,
  iconIds: Set<string>,
  value: string,
  path: string
): void {
  if (!isIconIdOrAssetPath(iconIds, value)) {
    reportError(
      sink,
      'RULE-01',
      `iconSvgId/资源路径非法：${value}（既不在 validIconSvgIds 也无 / 或 .webp/.svg/.png/.jpg 后缀）`,
      path
    );
  }
}

interface EffectEntry {
  path: string;
  effects: EffectSpec[];
}

function collectEffectEntries(pack: ScenarioPack): EffectEntry[] {
  const entries: EffectEntry[] = [];

  const collectEventEffects = (event: GameEventDef, basePath: string): void => {
    event.choices.forEach((choice, choiceIndex) => {
      const choicePath = `${basePath}.choices[${choiceIndex}]`;
      if (choice.safeEffects) {
        entries.push({ path: `${choicePath}.safeEffects`, effects: choice.safeEffects });
      }
      if (choice.riskOutcome) {
        entries.push({
          path: `${choicePath}.riskOutcome.winEffects`,
          effects: choice.riskOutcome.winEffects,
        });
        entries.push({
          path: `${choicePath}.riskOutcome.loseEffects`,
          effects: choice.riskOutcome.loseEffects,
        });
      }
    });
  };

  pack.events.forEach((event, eventIndex) => collectEventEffects(event, `events[${eventIndex}]`));
  pack.lifeTracks.companionEncounters.forEach((event, eventIndex) =>
    collectEventEffects(event, `lifeTracks.companionEncounters[${eventIndex}]`)
  );
  pack.npcs.forEach((npc, npcIndex) => {
    npc.arcNodes.forEach((arc, arcIndex) => {
      arc.choices.forEach((choice, choiceIndex) => {
        entries.push({
          path: `npcs[${npcIndex}].arcNodes[${arcIndex}].choices[${choiceIndex}].effects`,
          effects: choice.effects,
        });
      });
    });
  });
  return entries;
}

interface ConditionEntry {
  path: string;
  condition: ConditionSpec;
}

function collectConditionEntries(pack: ScenarioPack): ConditionEntry[] {
  const entries: ConditionEntry[] = [];
  pack.events.forEach((event, index) =>
    entries.push({ path: `events[${index}].condition`, condition: event.condition })
  );
  pack.lifeTracks.companionEncounters.forEach((event, index) =>
    entries.push({
      path: `lifeTracks.companionEncounters[${index}].condition`,
      condition: event.condition,
    })
  );
  pack.phoneFeed.forEach((template, index) =>
    entries.push({ path: `phoneFeed[${index}].condition`, condition: template.condition })
  );
  pack.lifeTracks.familyMilestoneLetters.forEach((template, index) =>
    entries.push({
      path: `lifeTracks.familyMilestoneLetters[${index}].condition`,
      condition: template.condition,
    })
  );
  pack.npcs.forEach((npc, npcIndex) => {
    npc.arcNodes.forEach((arc, arcIndex) =>
      entries.push({
        path: `npcs[${npcIndex}].arcNodes[${arcIndex}].condition`,
        condition: arc.condition,
      })
    );
  });
  return entries;
}

/** RULE-01：ID 闭环引用检查（0 悬空） */
function lintRule01(pack: ScenarioPack, sink: LintSink): void {
  const beltIds = buildIdSet(pack.belts.map((belt) => belt.id));
  const commodityIds = buildIdSet(pack.commodities.map((commodity) => commodity.id));
  const vehicleIds = buildIdSet(pack.vehicles.map((vehicle) => vehicle.id));
  const townIds = buildIdSet(pack.townsGeo.map((town) => String(town.id)));
  const npcIds = buildIdSet(pack.npcs.map((npc) => npc.id));
  const cameoIds = buildIdSet(pack.cameos.map((cameo) => cameo.id));
  const weatherIds = buildIdSet(pack.weather.weathers.map((weather) => weather.id));
  const iconIds = buildIdSet(pack.validIconSvgIds);
  const templateIds = buildIdSet(pack.phoneFeed.map((template) => template.id));
  const actIds = buildIdSet(pack.eraTimeline.acts.map((act) => act.id));
  const senderIds = new Set<string>([...npcIds, ...cameoIds, SYSTEM_SENDER_ID]);

  pack.townsGeo.forEach((town, index) => {
    assertRef(sink, beltIds, town.belt, 'belt', `townsGeo[${index}].belt`);
  });
  pack.eraTimeline.infraMilestones.forEach((milestone, index) => {
    (milestone.affectedBelts ?? []).forEach((belt, beltIndex) =>
      assertRef(
        sink,
        beltIds,
        belt,
        'belt',
        `eraTimeline.infraMilestones[${index}].affectedBelts[${beltIndex}]`
      )
    );
  });
  pack.townsLore.forEach((lore, index) => {
    assertRef(sink, commodityIds, lore.specialtyCommodityId, 'commodityId', `townsLore[${index}].specialtyCommodityId`);
  });
  pack.commodities.forEach((commodity, index) => {
    commodity.productionBelts.forEach((belt, beltIndex) =>
      assertRef(sink, beltIds, belt, 'belt', `commodities[${index}].productionBelts[${beltIndex}]`)
    );
    commodity.demandBelts.forEach((belt, beltIndex) =>
      assertRef(sink, beltIds, belt, 'belt', `commodities[${index}].demandBelts[${beltIndex}]`)
    );
    assertRef(sink, iconIds, commodity.iconSvgId, 'iconSvgId', `commodities[${index}].iconSvgId`);
  });
  pack.vehicles.forEach((vehicle, index) => {
    assertRef(sink, iconIds, vehicle.iconSvgId, 'iconSvgId', `vehicles[${index}].iconSvgId`);
  });
  assertRef(sink, vehicleIds, pack.economy.startingVehicleId, 'startingVehicleId', 'economy.startingVehicleId');
  assertRef(sink, townIds, String(pack.economy.defaultStartTownId), 'defaultStartTownId', 'economy.defaultStartTownId');

  assertRef(sink, weatherIds, pack.weather.defaultWeatherId, 'weatherId', 'weather.defaultWeatherId');
  pack.weather.climateSeasonMatrix.forEach((row, index) => {
    Object.keys(row.weights).forEach((weatherId) =>
      assertRef(sink, weatherIds, weatherId, 'weatherId', `weather.climateSeasonMatrix[${index}].weights.${weatherId}`)
    );
  });
  pack.weather.weathers.forEach((weather, index) => {
    weather.surgeCommodityIds.forEach((commodityId, commodityIndex) =>
      assertRef(
        sink,
        commodityIds,
        commodityId,
        'commodityId',
        `weather.weathers[${index}].surgeCommodityIds[${commodityIndex}]`
      )
    );
  });

  pack.npcs.forEach((npc, index) => {
    assertRef(sink, beltIds, npc.homeBelt, 'belt', `npcs[${index}].homeBelt`);
    Object.values(npc.portraitByEra).forEach((iconId, iconIndex) =>
      assertIconIdOrAssetPath(sink, iconIds, iconId, `npcs[${index}].portraitByEra[${iconIndex}]`)
    );
    Object.keys(npc.portraitByEra).forEach((actId) => {
      if (!actIds.has(actId)) {
        reportError(sink, 'RULE-01', `portraitByEra 引用不存在的幕：${actId}`, `npcs[${index}].portraitByEra`);
      }
    });
    npc.chronicleByAct.forEach((entry, entryIndex) => {
      if (!actIds.has(entry.actId)) {
        reportError(
          sink,
          'RULE-01',
          `chronicleByAct 引用不存在的幕：${entry.actId}`,
          `npcs[${index}].chronicleByAct[${entryIndex}].actId`
        );
      }
    });
  });
  pack.cameos.forEach((cameo, index) => {
    assertIconIdOrAssetPath(sink, iconIds, cameo.avatarSvgOrPath, `cameos[${index}].avatarSvgOrPath`);
  });

  const checkPhoneTemplate = (
    template: { channel: string; senderId: string; marketShock?: { commodityId: string; belt?: string } },
    path: string
  ): void => {
    assertRef(sink, senderIds, template.senderId, 'senderId', `${path}.senderId`);
    if (template.marketShock) {
      if (template.channel !== 'news') {
        reportError(
          sink,
          'RULE-01',
          'marketShock 仅允许出现在 channel === "news" 的手机消息模板上',
          `${path}.marketShock`
        );
      }
      assertRef(sink, commodityIds, template.marketShock.commodityId, 'commodityId', `${path}.marketShock.commodityId`);
      if (template.marketShock.belt !== undefined) {
        assertRef(sink, beltIds, template.marketShock.belt, 'belt', `${path}.marketShock.belt`);
      }
    }
  };
  pack.phoneFeed.forEach((template, index) => checkPhoneTemplate(template, `phoneFeed[${index}]`));
  pack.lifeTracks.familyMilestoneLetters.forEach((template, index) =>
    checkPhoneTemplate(template, `lifeTracks.familyMilestoneLetters[${index}]`)
  );

  pack.events.forEach((event, index) => {
    if (event.speakerId !== undefined) {
      assertRef(sink, senderIds, event.speakerId, 'speakerId', `events[${index}].speakerId`);
    }
  });
  pack.lifeTracks.companionEncounters.forEach((event, index) => {
    if (event.speakerId !== undefined) {
      assertRef(
        sink,
        senderIds,
        event.speakerId,
        'speakerId',
        `lifeTracks.companionEncounters[${index}].speakerId`
      );
    }
  });

  for (const entry of collectEffectEntries(pack)) {
    entry.effects.forEach((effect, index) => {
      const path = `${entry.path}[${index}]`;
      switch (effect.type) {
        case 'cargo':
          assertRef(sink, commodityIds, effect.commodityId, 'commodityId', `${path}.commodityId`);
          break;
        case 'heat':
          if (effect.commodityId !== undefined) {
            assertRef(sink, commodityIds, effect.commodityId, 'commodityId', `${path}.commodityId`);
          }
          break;
        case 'npcTrust':
          assertRef(sink, npcIds, effect.npcId, 'npcId', `${path}.npcId`);
          break;
        case 'pushPhoneMsg':
          assertRef(sink, templateIds, effect.templateId, 'pushPhoneMsg.templateId', `${path}.templateId`);
          break;
        case 'grantFriendLoan':
          assertRef(sink, npcIds, effect.npcId, 'npcId', `${path}.npcId`);
          break;
        default:
          break;
      }
    });
  }

  for (const entry of collectConditionEntries(pack)) {
    const condition = entry.condition;
    condition.belts?.forEach((belt, index) =>
      assertRef(sink, beltIds, belt, 'belt', `${entry.path}.belts[${index}]`)
    );
    condition.weatherIds?.forEach((weatherId, index) =>
      assertRef(sink, weatherIds, weatherId, 'weatherId', `${entry.path}.weatherIds[${index}]`)
    );
    if (condition.minNpcTrust) {
      Object.keys(condition.minNpcTrust).forEach((npcId) =>
        assertRef(sink, npcIds, npcId, 'npcId', `${entry.path}.minNpcTrust.${npcId}`)
      );
    }
  }
}

/** RULE-02：模板变量白名单检查 */
function lintRule02(pack: ScenarioPack, sink: LintSink): void {
  const checkText = (text: string | undefined, path: string): void => {
    if (typeof text !== 'string') return;
    for (const match of text.matchAll(/\{([^{}]*)\}/g)) {
      const variable = match[1];
      if (!TEMPLATE_VAR_SET.has(variable)) {
        reportError(
          sink,
          'RULE-02',
          `未知模板占位符 {${variable}}（白名单仅 ${TEMPLATE_VARIABLE_WHITELIST.join(' / ')}）`,
          path
        );
      }
    }
  };

  pack.phoneFeed.forEach((template, index) => {
    checkText(template.titleZh, `phoneFeed[${index}].titleZh`);
    checkText(template.bodyZh, `phoneFeed[${index}].bodyZh`);
  });
  pack.lifeTracks.familyMilestoneLetters.forEach((template, index) => {
    checkText(template.titleZh, `lifeTracks.familyMilestoneLetters[${index}].titleZh`);
    checkText(template.bodyZh, `lifeTracks.familyMilestoneLetters[${index}].bodyZh`);
  });
  pack.events.forEach((event, index) => checkText(event.bodyZh, `events[${index}].bodyZh`));
  pack.lifeTracks.companionEncounters.forEach((event, index) => {
    checkText(event.titleZh, `lifeTracks.companionEncounters[${index}].titleZh`);
    checkText(event.bodyZh, `lifeTracks.companionEncounters[${index}].bodyZh`);
  });
  pack.npcs.forEach((npc, npcIndex) => {
    npc.arcNodes.forEach((arc, arcIndex) =>
      checkText(arc.dialogueZh, `npcs[${npcIndex}].arcNodes[${arcIndex}].dialogueZh`)
    );
  });
  pack.townsLore.forEach((lore, index) => checkText(lore.loreBlurbZh, `townsLore[${index}].loreBlurbZh`));

  for (const entry of collectEffectEntries(pack)) {
    entry.effects.forEach((effect, index) => {
      if (effect.type === 'recordChronicle') {
        checkText(effect.textZh, `${entry.path}[${index}].textZh`);
      }
    });
  }
}

interface LossCostEstimate {
  netValue: number;
  freshnessLoss: boolean;
  delayDays: boolean;
}

function estimateLossCost(pack: ScenarioPack, effects: EffectSpec[]): LossCostEstimate {
  let netValue = 0;
  let freshnessLoss = false;
  let delayDays = false;
  for (const effect of effects) {
    switch (effect.type) {
      case 'cash':
        netValue += effect.delta;
        break;
      case 'cargo': {
        const commodity = pack.commodities.find((item) => item.id === effect.commodityId);
        netValue += (commodity?.basePrice ?? 0) * effect.qtyDelta;
        break;
      }
      case 'freshness':
        if (effect.delta < 0) freshnessLoss = true;
        break;
      case 'delayDays':
        if (effect.days > 0) delayDays = true;
        break;
      default:
        break;
    }
  }
  return { netValue, freshnessLoss, delayDays };
}

/** RULE-03：禁止“输了反赚”的 riskOutcome（覆盖事件池与可选偶遇池） */
function lintRule03(pack: ScenarioPack, sink: LintSink): void {
  const checkPool = (events: GameEventDef[], basePath: string): void => {
    events.forEach((event, eventIndex) => {
      event.choices.forEach((choice, choiceIndex) => {
        if (!choice.riskOutcome) return;
        const path = `${basePath}[${eventIndex}].choices[${choiceIndex}].riskOutcome.loseEffects`;
        const estimate = estimateLossCost(pack, choice.riskOutcome.loseEffects);
        if (!(estimate.netValue < 0 || estimate.freshnessLoss || estimate.delayDays)) {
          reportError(
            sink,
            'RULE-03',
            `风险失败分支没有真实代价（现金+货物估值=${estimate.netValue}，无鲜度损失、无延误）`,
            path
          );
        }
      });
    });
  };

  checkPool(pack.events, 'events');
  checkPool(pack.lifeTracks.companionEncounters, 'lifeTracks.companionEncounters');
}

/** RULE-04：生命周期合法性 + 第一幕 T1 商品覆盖 */
function lintRule04(pack: ScenarioPack, sink: LintSink): void {
  pack.commodities.forEach((commodity, index) => {
    const { introYear, peakYears, sunsetYear } = commodity.lifecycle;
    const path = `commodities[${index}].lifecycle`;
    if (introYear > peakYears[0]) {
      reportError(sink, 'RULE-04', `introYear (${introYear}) 不得晚于 peakYears[0] (${peakYears[0]})`, path);
    }
    if (peakYears[0] > peakYears[1]) {
      reportError(
        sink,
        'RULE-04',
        `peakYears 必须升序（${peakYears[0]} > ${peakYears[1]}）`,
        path
      );
    }
    if (sunsetYear !== undefined && peakYears[1] >= sunsetYear) {
      reportError(
        sink,
        'RULE-04',
        `peakYears[1] (${peakYears[1]}) 必须早于 sunsetYear (${sunsetYear})`,
        path
      );
    }
  });

  const firstAct = pack.eraTimeline.acts[0];
  if (!firstAct) {
    reportError(sink, 'RULE-04', '剧本至少需要一个 EraActDef', 'eraTimeline.acts');
    return;
  }
  const hasTierOne = pack.commodities.some(
    (commodity) => commodity.tier === 1 && commodity.lifecycle.introYear <= firstAct.endYear
  );
  if (!hasTierOne) {
    reportError(
      sink,
      'RULE-04',
      `第一幕（${firstAct.startYear}-${firstAct.endYear}）窗口内不存在 tier === 1 的上架商品`,
      'eraTimeline.acts[0]'
    );
  }
}

/** RULE-05：五年纪事无空洞 */
function lintRule05(pack: ScenarioPack, sink: LintSink): void {
  pack.npcs.forEach((npc, npcIndex) => {
    npc.chronicleByAct.forEach((entry, entryIndex) => {
      TRUST_TIERS.forEach((tier) => {
        const text = entry.byTrustTier[tier];
        if (typeof text !== 'string' || text.trim().length === 0) {
          reportError(
            sink,
            'RULE-05',
            `交情档位 ${tier} 的回放文案为空`,
            `npcs[${npcIndex}].chronicleByAct[${entryIndex}].byTrustTier.${tier}`
          );
        }
      });
    });

    pack.eraTimeline.acts.forEach((act, actIndex) => {
      if (npc.introYear > act.endYear) return;
      const hasDefault = npc.chronicleByAct.some(
        (entry) => entry.actId === act.id && entry.requiredFlag === undefined
      );
      if (!hasDefault) {
        reportError(
          sink,
          'RULE-05',
          `NPC ${npc.id} 在幕 ${act.id} 缺少无 requiredFlag 的默认纪事条目`,
          `npcs[${npcIndex}].chronicleByAct（acts[${actIndex}] ${act.id}）`
        );
      }
    });
  });
}

/** RULE-06：可选支线零强制（每个偶遇必须含永久婉拒分支） */
function lintRule06(pack: ScenarioPack, sink: LintSink): void {
  const declinedFlag = pack.lifeTracks.romanceDeclinedFlag;
  pack.lifeTracks.companionEncounters.forEach((event, eventIndex) => {
    const hasDecline = event.choices.some((choice) =>
      (choice.safeEffects ?? []).some(
        (effect) =>
          effect.type === 'setFlag' && effect.flag === declinedFlag && effect.value !== false
      )
    );
    if (!hasDecline) {
      reportError(
        sink,
        'RULE-06',
        `偶遇事件缺少写入 ${declinedFlag} 的永久婉拒选项`,
        `lifeTracks.companionEncounters[${eventIndex}].choices`
      );
    }
  });
}

/** RULE-07：地理风物完整性 */
function lintRule07(pack: ScenarioPack, sink: LintSink): void {
  const geoIds = new Set(pack.townsGeo.map((town) => town.id));
  const loreById = new Map<number, number>();
  pack.townsLore.forEach((lore, index) => {
    const count = (loreById.get(lore.townId) ?? 0) + 1;
    loreById.set(lore.townId, count);
    if (count > 1) {
      reportError(
        sink,
        'RULE-07',
        `townsLore 出现重复城镇条目：${lore.townId}（应一一对应）`,
        `townsLore[${index}]`
      );
    }
    if (!geoIds.has(lore.townId)) {
      reportError(
        sink,
        'RULE-07',
        `townsLore 存在多余城镇：${lore.townId}（townsGeo 中不存在）`,
        `townsLore[${index}]`
      );
    }
  });
  pack.townsGeo.forEach((town, index) => {
    if (!loreById.has(town.id)) {
      reportError(sink, 'RULE-07', `城镇 ${town.id} 缺少 TownLoreRecord`, `townsGeo[${index}]`);
    }
  });

  const seenBlurbs = new Map<string, number>();
  pack.townsLore.forEach((lore, index) => {
    const text = typeof lore.loreBlurbZh === 'string' ? lore.loreBlurbZh : '';
    const length = [...text].length;
    if (length < 15 || length > 60) {
      reportError(
        sink,
        'RULE-07',
        `loreBlurbZh 长度 ${length} 不在 15..60 字符区间`,
        `townsLore[${index}].loreBlurbZh`
      );
    }
    const normalized = text.trim();
    const previous = seenBlurbs.get(normalized);
    if (previous !== undefined) {
      reportError(
        sink,
        'RULE-07',
        `loreBlurbZh 与 townsLore[${previous}] 重复，疑似占位垃圾文本`,
        `townsLore[${index}].loreBlurbZh`
      );
    } else {
      seenBlurbs.set(normalized, index);
    }
  });
}

function scanEmoji(value: unknown, path: string, sink: LintSink): void {
  if (typeof value === 'string') {
    if (EMOJI_PATTERN.test(value)) {
      reportError(sink, 'RULE-08', `检测到系统原生 Emoji：${JSON.stringify(value)}`, path);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => scanEmoji(item, `${path}[${index}]`, sink));
    return;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      scanEmoji(item, path ? `${path}.${key}` : key, sink);
    }
  }
}

/** RULE-08：零原生 Emoji 门禁（递归覆盖全部内容文案与图标 ID） */
function lintRule08(pack: ScenarioPack, sink: LintSink): void {
  scanEmoji(pack, 'pack', sink);
}

/** RULE-09：全图零同城套利 + 迷雾零泄价 + 经济参数守恒 */
function lintRule09(pack: ScenarioPack, sink: LintSink): void {
  const spread = pack.economy.sellSpreadRatio;
  if (!(spread > 0 && spread < 1)) {
    reportError(
      sink,
      'RULE-09',
      `economy.sellSpreadRatio 必须满足 0 < ratio < 1（当前 ${spread}）`,
      'economy.sellSpreadRatio'
    );
  }

  let state;
  try {
    state = createInitialState(pack);
  } catch (error) {
    reportError(sink, 'RULE-09', `无法创建初始状态以校验经济不变量：${(error as Error).message}`, 'economy');
    return;
  }
  const engine = new GameEngine(pack, state);
  const visited = new Set(state.visitedTownIds);
  const loreById = new Map(pack.townsLore.map((lore) => [lore.townId, lore]));
  const year = state.calendar.year;
  const priceLeakKey = /price|stock|buy|sell|quote/i;

  for (const town of pack.townsGeo) {
    const lore = loreById.get(town.id);
    if (!lore) continue;
    for (const commodity of pack.commodities) {
      if (!isCommodityOnShelf(commodity, year)) continue;
      const economics = computeCommodityEconomics(pack, state, town, lore, commodity);
      if (!(economics.sellPrice < economics.buyPrice)) {
        reportError(
          sink,
          'RULE-09',
          `同城套利：城镇 ${town.id} 商品 ${commodity.id} 卖价 ${economics.sellPrice} 不低于买价 ${economics.buyPrice}`,
          `townsGeo(${town.id}) × commodities(${commodity.id})`
        );
      }
    }

    if (visited.has(town.id)) continue;
    const quote = engine.getTownMarketQuote(town.id);
    if (quote !== null) {
      reportError(
        sink,
        'RULE-09',
        `未访城镇 ${town.id} 泄露了精确报价（getTownMarketQuote 应返回 null）`,
        `townsGeo(${town.id})`
      );
    }
    const intel = engine.getTownCoarseIntel(town.id);
    if (!intel) continue;
    const leakKeys = Object.keys(intel).filter((key) => priceLeakKey.test(key));
    if (leakKeys.length > 0) {
      reportError(
        sink,
        'RULE-09',
        `未访城镇 ${town.id} 的粗略情报包含价格/库存键：${leakKeys.join(', ')}`,
        `townsGeo(${town.id})`
      );
    }
    if (intel.visibility === 'fog') {
      if (intel.weatherId !== undefined) {
        reportError(
          sink,
          'RULE-09',
          `fog 城镇 ${town.id} 不应携带 weatherId`,
          `townsGeo(${town.id}).coarseIntel`
        );
      }
      if (intel.specialtyHintBand !== undefined) {
        reportError(
          sink,
          'RULE-09',
          `fog 城镇 ${town.id} 不应携带 specialtyHintBand`,
          `townsGeo(${town.id}).coarseIntel`
        );
      }
    }
  }
}

/** RULE-10：无头 Bot 动态曲线检查（仅在传入 botSeeds 时执行） */
function lintRule10(pack: ScenarioPack, seeds: number[] | undefined, sink: LintSink): void {
  if (!seeds || seeds.length === 0) return;
  for (const seed of seeds) {
    const path = `bot.seed(${seed})`;
    try {
      const summary = runHeadlessBot(pack, seed);
      if (!summary.completed) {
        reportError(
          sink,
          'RULE-10',
          `Bot 未抵达剧本终点（停在 ${summary.finalYear}-${summary.finalMonth}）`,
          path
        );
      }
      if (summary.lifeTracksTouched) {
        reportError(sink, 'RULE-10', 'Bot 触碰了 lifeTracks 可选支线（应保持零强制）', path);
      }
      if (!(summary.finalNetWorth > pack.economy.startingCash)) {
        reportError(
          sink,
          'RULE-10',
          `Bot 终局净值 ${summary.finalNetWorth} 未超过起始现金 ${pack.economy.startingCash}`,
          path
        );
      }
    } catch (error) {
      reportError(sink, 'RULE-10', `Bot 运行异常：${(error as Error).message}`, path);
    }
  }
}

export interface PlayerCopyEntry {
  path: string;
  text: string;
}

/** 收集剧本内全部玩家可见中文文案条目，供 RULE-STYLE 与仿真体检报告复用 */
export function collectPlayerFacingCopy(pack: ScenarioPack): PlayerCopyEntry[] {
  const entries: PlayerCopyEntry[] = [];
  const pushText = (text: string | undefined, path: string): void => {
    if (typeof text === 'string' && text.length > 0) {
      entries.push({ path, text });
    }
  };

  const collectEventCopy = (event: GameEventDef, basePath: string): void => {
    pushText(event.titleZh, `${basePath}.titleZh`);
    pushText(event.bodyZh, `${basePath}.bodyZh`);
    event.choices.forEach((choice, choiceIndex) => {
      const choicePath = `${basePath}.choices[${choiceIndex}]`;
      pushText(choice.labelZh, `${choicePath}.labelZh`);
      pushText(choice.safeTextZh, `${choicePath}.safeTextZh`);
      if (choice.riskOutcome) {
        pushText(choice.riskOutcome.winTextZh, `${choicePath}.riskOutcome.winTextZh`);
        pushText(choice.riskOutcome.loseTextZh, `${choicePath}.riskOutcome.loseTextZh`);
      }
    });
  };

  pack.events.forEach((event, index) => collectEventCopy(event, `events[${index}]`));
  pack.lifeTracks.companionEncounters.forEach((event, index) =>
    collectEventCopy(event, `lifeTracks.companionEncounters[${index}]`)
  );

  pack.npcs.forEach((npc, npcIndex) => {
    npc.arcNodes.forEach((arc, arcIndex) => {
      const arcPath = `npcs[${npcIndex}].arcNodes[${arcIndex}]`;
      pushText(arc.dialogueZh, `${arcPath}.dialogueZh`);
      arc.choices.forEach((choice, choiceIndex) => {
        pushText(choice.labelZh, `${arcPath}.choices[${choiceIndex}].labelZh`);
        pushText(choice.replyZh, `${arcPath}.choices[${choiceIndex}].replyZh`);
      });
    });
    npc.chronicleByAct.forEach((entry, entryIndex) => {
      for (const [tier, text] of Object.entries(entry.byTrustTier)) {
        pushText(text, `npcs[${npcIndex}].chronicleByAct[${entryIndex}].byTrustTier.${tier}`);
      }
    });
  });

  pack.cameos.forEach((cameo, cameoIndex) => {
    cameo.catchphrasesZh.forEach((phrase, phraseIndex) => {
      pushText(phrase, `cameos[${cameoIndex}].catchphrasesZh[${phraseIndex}]`);
    });
  });

  pack.phoneFeed.forEach((template, index) => {
    pushText(template.titleZh, `phoneFeed[${index}].titleZh`);
    pushText(template.bodyZh, `phoneFeed[${index}].bodyZh`);
  });

  pack.lifeTracks.familyMilestoneLetters.forEach((template, index) => {
    pushText(template.titleZh, `lifeTracks.familyMilestoneLetters[${index}].titleZh`);
    pushText(template.bodyZh, `lifeTracks.familyMilestoneLetters[${index}].bodyZh`);
  });

  pack.townsLore.forEach((lore, index) => {
    pushText(lore.loreBlurbZh, `townsLore[${index}].loreBlurbZh`);
  });

  pack.eraTimeline.acts.forEach((act, actIndex) => {
    act.macroHeadlineZh.forEach((headline, headlineIndex) => {
      pushText(headline, `eraTimeline.acts[${actIndex}].macroHeadlineZh[${headlineIndex}]`);
    });
    pushText(act.summaryReviewPromptZh, `eraTimeline.acts[${actIndex}].summaryReviewPromptZh`);
  });

  return entries;
}

/** RULE-STYLE：AI 八股 / 套话预警（仅输出 warning，绝不升级为 error） */
function lintRuleStyle(pack: ScenarioPack, sink: LintSink): void {
  for (const entry of collectPlayerFacingCopy(pack)) {
    for (const hit of scanAiCliches(entry.text)) {
      const categoryLabel = CLICHE_CATEGORY_LABEL_ZH[hit.category];
      reportWarning(
        sink,
        'RULE-STYLE',
        `命中疑似 AI 套话「${hit.phrase}」[${categoryLabel}]：${hit.noteZh}`,
        entry.path
      );
    }
  }
}

/**
 * 对单个 ScenarioPack 执行 RULE-01 ~ RULE-10 及 RULE-STYLE 风格预警。
 * botSeeds 非空时追加 RULE-10 无头 Bot 动态曲线检查。
 */
export function lintScenarioPack(
  pack: ScenarioPack,
  opts: ContentLintOptions = {}
): ContentLintResult {
  const sink: LintSink = { errors: [], warnings: [] };

  lintRule01(pack, sink);
  lintRule02(pack, sink);
  lintRule03(pack, sink);
  lintRule04(pack, sink);
  lintRule05(pack, sink);
  lintRule06(pack, sink);
  lintRule07(pack, sink);
  lintRule08(pack, sink);
  lintRule09(pack, sink);
  lintRule10(pack, opts.botSeeds, sink);
  lintRuleStyle(pack, sink);

  return {
    scenarioId: pack.id,
    ok: sink.errors.length === 0,
    errors: sink.errors,
    warnings: sink.warnings,
  };
}

function printResult(result: ContentLintResult): void {
  const issues = [...result.errors, ...result.warnings];
  for (const issue of issues) {
    const location = issue.path ? ` ${issue.path}` : '';
    console.log(`[${issue.ruleId}][${issue.severity}]${location}: ${issue.message}`);
  }
  const status = result.ok ? 'PASS' : 'FAIL';
  console.log(
    `[lint:content] ${status} scenario=${result.scenarioId} errors=${result.errors.length} warnings=${result.warnings.length}`
  );
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return /lint_content\.(ts|js)$/.test(entry.replace(/\\/g, '/'));
}

if (isDirectRun()) {
  const packs = listScenarios();
  if (packs.length === 0) {
    console.error('[lint:content] registry 中没有任何剧本');
    process.exit(1);
  }
  let errorCount = 0;
  let warningCount = 0;
  for (const pack of packs) {
    const result = lintScenarioPack(pack, { botSeeds: [1, 2, 3, 4, 5] });
    printResult(result);
    errorCount += result.errors.length;
    warningCount += result.warnings.length;
  }
  console.log(
    `[lint:content] summary scenarios=${packs.length} errors=${errorCount} warnings=${warningCount}`
  );
  process.exit(errorCount > 0 ? 1 : 0);
}
