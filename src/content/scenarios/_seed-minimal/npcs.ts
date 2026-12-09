import type { NpcChronicleEntryDef, MajorNpcDef } from '../../../types/scenario';

const mentorDefaultChronicle: NpcChronicleEntryDef = {
  actId: 'act_1',
  byTrustTier: {
    stranger: '陈师傅在县车站附近摆摊修车，见了你只当是个面熟的后生。',
    acquaintance: '陈师傅记得你爱跑云溪那条线，偶尔帮你留意货车班次。',
    trusted: '陈师傅把你当半个徒弟，逢人便说这后生跑货有分寸。',
    sworn: '陈师傅把压箱底的进货门路都告诉了你，只盼你别把本钱赔进去。',
  },
};

const mentorHelpedChronicle: NpcChronicleEntryDef = {
  actId: 'act_1',
  requiredFlag: 'mentor_helped',
  byTrustTier: {
    stranger: '你帮陈师傅修过一回车，此后见面点头，话仍不多。',
    acquaintance: '你替陈师傅跑过一趟急货，他逢集便给你留个热茶位。',
    trusted: '陈师傅认准你讲义气，把熟客的地址本撕下两页塞给你。',
    sworn: '你与陈师傅成了过命的交情，他托人捎话：路上缺钱尽管开口。',
  },
};

export const seedNpcs: MajorNpcDef[] = [
  {
    id: 'npc_mentor',
    nameZh: '陈师傅',
    introYear: 2000,
    homeBelt: 'belt_alpha',
    archetypeLabelZh: '老派行商',
    portraitByEra: { act_1: 'icon_portrait_mentor' },
    favorSkill: {
      id: 'favor_reveal_nearby',
      nameZh: '问路摸货',
      descZh: '陈师傅跑了几十年车，随口几句就能替你点出附近值得跑一趟的集镇',
      minTrustTier: 'acquaintance',
      cooldownDays: 20,
      effect: { kind: 'reveal_nearby', count: 2 },
    },
    arcNodes: [
      {
        id: 'mentor_arc_first_favor',
        condition: { yearMin: 2001 },
        dialogueZh: '陈师傅在车场拦住你：最近有批货没人敢接，你要是愿意搭把手，我把路子分你一半。',
        choices: [
          {
            labelZh: '帮陈师傅跑一趟',
            replyZh: '陈师傅拍拍你的肩，说这趟人情他记下了。',
            effects: [
              { type: 'setFlag', flag: 'mentor_helped', value: true },
              { type: 'npcTrust', npcId: 'npc_mentor', delta: 12 },
            ],
          },
          {
            labelZh: '手头紧，改日再说',
            replyZh: '陈师傅摆摆手，说明白人都有一本难念的账。',
            effects: [{ type: 'npcTrust', npcId: 'npc_mentor', delta: 2 }],
          },
        ],
      },
    ],
    chronicleByAct: [mentorDefaultChronicle, mentorHelpedChronicle],
  },
];
