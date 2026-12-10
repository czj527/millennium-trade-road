/**
 * 玩家可见中文文案的「去 AI 味 / 反八股」预警词表（单一正本）。
 *
 * - 同时供 `scripts/lint_content.ts`（仅输出 warning，不误杀刻意修辞）
 *   与内部审阅台 `/studio.html` 剧本阅览室实时高亮复用。
 * - 后续完成 `WRITING_BIBLE.md` 后可直接扩充本表，无需改脚本逻辑。
 */

export type ClicheCategory = 'grand_slogan' | 'melodrama_body' | 'scenery_template' | 'preachy_ending';

export interface AiClicheEntry {
  phrase: string;
  category: ClicheCategory;
  noteZh: string;
}

export const CLICHE_CATEGORY_LABEL_ZH: Record<ClicheCategory, string> = {
  grand_slogan: '宏大套话',
  melodrama_body: '网文/AI 表情套招',
  scenery_template: '写景八股模板',
  preachy_ending: '说教拔高收尾',
};

export const AI_CLICHE_WORDLIST: readonly AiClicheEntry[] = [
  { phrase: '命运的齿轮', category: 'grand_slogan', noteZh: '高频 AI 转折套话，改写具体发生了哪件小事' },
  { phrase: '时代的洪流', category: 'grand_slogan', noteZh: '过于抽象，改写票价、班次、招牌或行当变化' },
  { phrase: '时代的浪潮', category: 'grand_slogan', noteZh: '空泛口号，优先给具象物件或人物处境' },
  { phrase: '时代的印记', category: 'grand_slogan', noteZh: '直接描写那个痕迹本身，不要替读者总结' },
  { phrase: '书写属于自己的', category: 'grand_slogan', noteZh: '典型 AI 鸡汤句式' },
  { phrase: '属于自己的篇章', category: 'grand_slogan', noteZh: '典型 AI 结尾套话' },
  { phrase: '星辰大海', category: 'grand_slogan', noteZh: '与年代纪实质感严重冲突' },
  { phrase: '波澜壮阔', category: 'grand_slogan', noteZh: '报道腔过重，拆成普通人眼前的变化' },
  { phrase: '时光荏苒', category: 'scenery_template', noteZh: '陈旧作文开头，改用具体年份、物价或物候' },
  { phrase: '岁月静好', category: 'scenery_template', noteZh: '网文/软文高频词' },
  { phrase: '人间烟火气', category: 'scenery_template', noteZh: '与其说“烟火气”，不如写油烟、塑料凳或吆喝声' },
  { phrase: '烟火人间', category: 'scenery_template', noteZh: '空泛概括，改写具体市井细节' },
  { phrase: '犹如一幅画卷', category: 'scenery_template', noteZh: 'AI 写景陈词' },
  { phrase: '宛如一幅', category: 'scenery_template', noteZh: 'AI 写景陈词' },
  { phrase: '勾勒出一幅', category: 'scenery_template', noteZh: 'AI 写景陈词' },
  { phrase: '沉淀着岁月的', category: 'scenery_template', noteZh: '改写掉漆、茶垢、水渍等真实磨损' },
  { phrase: '诉说着往昔', category: 'scenery_template', noteZh: '过度拟人化套话' },
  { phrase: '一抹淡淡的', category: 'scenery_template', noteZh: 'AI 修饰语高频堆砌' },
  { phrase: '悄然绽放', category: 'scenery_template', noteZh: '文风发腻' },
  { phrase: '娓娓道来', category: 'scenery_template', noteZh: '替对话贴标签，不如把话本身写自然' },
  { phrase: '嘴角微微上扬', category: 'melodrama_body', noteZh: 'AI 高频微表情模板' },
  { phrase: '嘴角勾起一抹', category: 'melodrama_body', noteZh: 'AI 高频微表情模板' },
  { phrase: '眼中闪过一丝', category: 'melodrama_body', noteZh: 'AI 高频眼神模板，改写具体动作或停顿' },
  { phrase: '眸中闪过', category: 'melodrama_body', noteZh: '网文古偶腔，不适合当代纪实人物' },
  { phrase: '不禁感慨万千', category: 'melodrama_body', noteZh: '直接报幕情绪，缺乏克制' },
  { phrase: '心中涌起一股暖流', category: 'melodrama_body', noteZh: '小学作文式煽情' },
  { phrase: '五味杂陈', category: 'melodrama_body', noteZh: '过度打包复杂情绪，改写沉默或一句岔开的话题' },
  { phrase: '百感交集', category: 'melodrama_body', noteZh: '情绪总结词，优先留白' },
  { phrase: '恍若隔世', category: 'melodrama_body', noteZh: '少用抽象词，用前后对照呈现落差' },
  { phrase: '或许这就是人生', category: 'preachy_ending', noteZh: '严禁说教拔高收尾，停在具象画面即可' },
  { phrase: '或许这就是生活', category: 'preachy_ending', noteZh: '严禁说教拔高收尾，停在具象画面即可' },
  { phrase: '人生何尝不是如此', category: 'preachy_ending', noteZh: '说教感过重' },
  { phrase: '只要心怀梦想', category: 'preachy_ending', noteZh: '廉价鸡汤收尾' },
  { phrase: '永远值得铭记', category: 'preachy_ending', noteZh: '替玩家下价值判断' },
  { phrase: '没有过不去的坎', category: 'preachy_ending', noteZh: '除非刻意刻画人物爱讲套话，否则慎用' },
] as const;

export interface ClicheHit {
  phrase: string;
  category: ClicheCategory;
  noteZh: string;
  index: number;
}

/** 扫描一段中文文本命中的预警词（保留每次出现位置，便于阅览室高亮与 Linter 汇总） */
export function scanAiCliches(
  text: string,
  wordlist: readonly AiClicheEntry[] = AI_CLICHE_WORDLIST
): ClicheHit[] {
  if (!text) return [];
  const hits: ClicheHit[] = [];
  for (const entry of wordlist) {
    if (!entry.phrase) continue;
    let cursor = text.indexOf(entry.phrase);
    while (cursor !== -1) {
      hits.push({
        phrase: entry.phrase,
        category: entry.category,
        noteZh: entry.noteZh,
        index: cursor,
      });
      cursor = text.indexOf(entry.phrase, cursor + entry.phrase.length);
    }
  }
  hits.sort((a, b) => a.index - b.index || b.phrase.length - a.phrase.length);
  return hits;
}
