import type { GameEventDef, LifeTracksPack } from '../../../types/scenario';

const companionEncounter: GameEventDef = {
  id: 'evt_companion_teahouse',
  category: 'cameo',
  speakerId: 'cameo_guest',
  repeatable: false,
  weight: 4,
  condition: { yearMin: 2001 },
  titleZh: '茶摊上有人替你留了个位子',
  bodyZh: '茶摊老板娘朝你努努嘴，说常来赶集的那位总问起你。你要坐下来喝这碗茶吗？',
  choices: [
    {
      labelZh: '坐下聊几句',
      safeTextZh: '你陪着喝了一碗茶，听了些家长里短。',
      safeEffects: [
        { type: 'cash', delta: -5 },
        { type: 'npcTrust', npcId: 'npc_mentor', delta: 2 },
      ],
    },
    {
      labelZh: '礼貌婉拒，专心跑货',
      safeTextZh: '你把茶钱放在桌上，转身去装货。往后的路，你还是一个人走。',
      safeEffects: [{ type: 'setFlag', flag: 'seed_romance_declined', value: true }],
    },
  ],
};

export const seedLifeTracks: LifeTracksPack = {
  romanceDeclinedFlag: 'seed_romance_declined',
  childMonthlyUpkeep: 25,
  housingOptions: [
    {
      id: 'home_yunxi_walkup',
      scope: 'hometown',
      basePrice2000: 18000,
      priceIndexByYear: { 2000: 1, 2003: 1.18, 2005: 1.35 },
      downPaymentRatio: 0.3,
      mortgageAnnualRate: 0.048,
      mortgageMonths: 120,
      nameZh: '云溪县城小两居',
      blurbZh: '六层砖楼，没有电梯，胜在离车站近，楼下就是菜市场。',
    },
  ],
  personalCars: [
    {
      id: 'car_seed_sedan',
      unlockYear: 2000,
      price: 900,
      nameZh: '二手小轿车',
      blurbZh: '漆面旧了些，发动机还精神，周末能带着家人去邻县转转。',
    },
  ],
  companionEncounters: [companionEncounter],
  familyMilestoneLetters: [
    {
      id: 'letter_family_first',
      channel: 'friend_dm',
      senderId: 'system_press',
      condition: { lifeTrackActive: ['partner'] },
      titleZh: '一封家书',
      bodyZh: '家里一切都好，勿念。你在{currentTown}要按时吃饭，别总拿冷馒头凑合。',
    },
  ],
};
