import type { GameEventDef } from '../../../types/scenario';

export const seedEvents: GameEventDef[] = [
  {
    id: 'evt_storm_road',
    category: 'weather',
    repeatable: false,
    weight: 8,
    condition: { weatherIds: ['storm'] },
    titleZh: '暴雨冲断了前头的土路',
    bodyZh: '雨下了一整夜，前方的土路塌了半边。几个司机蹲在路边抽烟，有人说能绕，有人说干脆等。',
    choices: [
      {
        labelZh: '赌一把，跟着前车硬闯',
        costHintZh: '可能省下一天，也可能赔钱误工',
        riskOutcome: {
          winChance: 0.55,
          winTextZh: '前车压出了一道硬辙，你跟着冲了过去，还顺手帮人带了段货。',
          winEffects: [{ type: 'cash', delta: 40 }],
          loseTextZh: '车轮陷进泥里，货磕坏了一角，修车又搭进去不少。',
          loseEffects: [
            { type: 'cash', delta: -35 },
            { type: 'delayDays', days: 1 },
          ],
        },
      },
      {
        labelZh: '掉头绕远路',
        safeTextZh: '多烧了油，倒也平平安安把货送到了。',
        safeEffects: [
          { type: 'cash', delta: -10 },
          { type: 'delayDays', days: 1 },
        ],
      },
    ],
  },
  {
    id: 'evt_market_gossip',
    category: 'market',
    speakerId: 'cameo_guest',
    repeatable: false,
    weight: 10,
    condition: { yearMin: 2001 },
    titleZh: '茶摊上听来的行情',
    bodyZh: '茶摊边有人说，邻县最近缺好货，出手价比往常高出一截，就是路不太好走。',
    choices: [
      {
        labelZh: '仔细打听清楚',
        safeTextZh: '你把零碎的话拼在一起，心里有了数。',
        safeEffects: [{ type: 'cash', delta: 12 }],
      },
      {
        labelZh: '请小贩帮忙留意',
        safeTextZh: '小贩答应赶集时替你多看两眼。',
        safeEffects: [{ type: 'npcTrust', npcId: 'npc_mentor', delta: 3 }],
      },
    ],
  },
];
