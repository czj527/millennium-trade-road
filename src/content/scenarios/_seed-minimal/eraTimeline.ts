import type { EraActDef, EraTimelinePack, InfraMilestoneDef } from '../../../types/scenario';

export const seedActs: EraActDef[] = [
  {
    id: 'act_1',
    startYear: 2000,
    endYear: 2005,
    titleZh: '第一幕 · 县乡公路上的第一桶金',
    uiThemeToken: 'ledger_paper',
    phoneDevice: 'pager_bw',
    macroHeadlineZh: ['县县通公路的号角吹响', '南下打工潮与返乡创业并存', '小城消费市场悄然抬头'],
    summaryReviewPromptZh: '这五年，你从哪一趟货里赚到了第一笔像样的钱？',
  },
];

export const seedInfraMilestones: InfraMilestoneDef[] = [
  {
    year: 2003,
    id: 'infra_seed_road',
    labelZh: '2003 县际公路硬化贯通',
    affectedBelts: [],
    travelTimeMult: 0.9,
    fareMult: 0.95,
    mapVisualLayer: 'national_road',
  },
];

export const seedEraTimeline: EraTimelinePack = {
  startYear: 2000,
  startMonth: 1,
  endYear: 2005,
  endMonth: 12,
  daysPerMonth: 30,
  acts: seedActs,
  infraMilestones: seedInfraMilestones,
};
