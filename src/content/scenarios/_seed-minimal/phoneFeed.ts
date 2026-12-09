import type { PhoneMessageTemplateDef } from '../../../types/scenario';

export const seedPhoneFeed: PhoneMessageTemplateDef[] = [
  {
    id: 'msg_news_fruit_shock',
    channel: 'news',
    senderId: 'system_press',
    condition: { yearMin: 2002 },
    titleZh: '邻县鲜果走俏',
    bodyZh: '本报讯：入夏以来邻县鲜果紧俏，{playerName}若在附近跑货，可留意行情。',
    marketShock: {
      commodityId: 'seed_fruit',
      belt: 'belt_beta',
      priceMult: 1.3,
      durationDays: 25,
    },
  },
  {
    id: 'msg_new_year_hello',
    channel: 'new_year',
    senderId: 'system_press',
    condition: { yearMin: 2000 },
    titleZh: '新春问候',
    bodyZh: '{playerName}，{year}年新春好。{homeTown}的家里人盼你平安，路上别太拼。',
  },
  {
    id: 'msg_friend_mentor',
    channel: 'friend_dm',
    senderId: 'npc_mentor',
    condition: { yearMin: 2002 },
    titleZh: '陈师傅的唠叨',
    bodyZh: '在{currentTown}还顺当吗？{vehicle.nameZh}装得下就别贪多，货压手了容易折价。',
  },
];
