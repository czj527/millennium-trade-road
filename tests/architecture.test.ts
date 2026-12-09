import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 架构纯度与零剧本硬编码门禁。
 * 与 scripts/check_repo.mjs 一致：先剥离注释，再扫描真实代码/字面量，
 * 避免把说明性注释里的示例 API 误判为运行时调用。
 */

const ROOT = process.cwd();
const ENGINE_DIR = path.join(ROOT, 'src', 'engine');

function listTsFiles(dir: string): string[] {
  const result: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...listTsFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      result.push(full);
    }
  }
  return result;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

interface EngineSource {
  rel: string;
  code: string;
}

const engineSources: EngineSource[] = listTsFiles(ENGINE_DIR)
  .map((file) => ({
    rel: path.relative(ROOT, file).replace(/\\/g, '/'),
    code: stripComments(fs.readFileSync(file, 'utf8')),
  }))
  .sort((a, b) => a.rel.localeCompare(b.rel));

const EXPECTED_ENGINE_MODULES = [
  'src/engine/botRunner.ts',
  'src/engine/calendar.ts',
  'src/engine/chronicle.ts',
  'src/engine/dslRunner.ts',
  'src/engine/index.ts',
  'src/engine/life.ts',
  'src/engine/market.ts',
  'src/engine/npcContacts.ts',
  'src/engine/rng.ts',
  'src/engine/storage.ts',
  'src/engine/travel.ts',
  'src/engine/weather.ts',
];

describe('架构纯度：src/engine 纯无头、零 UI/DOM 依赖', () => {
  it('引擎模块清单与 BRIEF 白名单完全一致', () => {
    expect(engineSources.map((item) => item.rel)).toEqual(EXPECTED_ENGINE_MODULES);
  });

  it('禁止引入 react / react-dom / maplibre-gl / ui / map / audio / styles', () => {
    const forbiddenImports: Array<{ name: string; pattern: RegExp }> = [
      { name: 'react', pattern: /from\s+['"]react['"]/ },
      { name: 'react-dom', pattern: /from\s+['"]react-dom['"]/ },
      { name: 'maplibre-gl', pattern: /from\s+['"]maplibre-gl['"]/ },
      { name: '../ui/', pattern: /from\s+['"][^'"]*\.\.\/(?:ui|map|audio|styles)\// },
    ];
    for (const source of engineSources) {
      for (const rule of forbiddenImports) {
        expect(source.code, `${source.rel} 命中禁止依赖 ${rule.name}`).not.toMatch(rule.pattern);
      }
    }
  });

  it('禁止访问 window / document / Math.random / Date.now', () => {
    const forbiddenGlobals: Array<{ name: string; pattern: RegExp }> = [
      { name: 'window', pattern: /\bwindow\s*\./ },
      { name: 'document', pattern: /\bdocument\s*\./ },
      { name: 'Math.random', pattern: /\bMath\s*\.\s*random\s*\(/ },
      { name: 'Date.now', pattern: /\bDate\s*\.\s*now\s*\(/ },
    ];
    for (const source of engineSources) {
      for (const rule of forbiddenGlobals) {
        expect(source.code, `${source.rel} 命中宿主 API ${rule.name}`).not.toMatch(rule.pattern);
      }
    }
  });
});

describe('零剧本硬编码：引擎只依赖 ScenarioPack + DSL', () => {
  it('年份词边界检测不会误伤 basePrice2000 属性名', () => {
    const yearPattern = /\b(?:2000|2001|2005|2020)\b/;
    expect('option.basePrice2000').not.toMatch(yearPattern);
    expect('const year = 2000;').toMatch(yearPattern);
  });

  it('不得出现独立年份字面量（2000/2001/2005/2020）', () => {
    const yearPattern = /\b(?:2000|2001|2005|2020)\b/;
    for (const source of engineSources) {
      expect(source.code, `${source.rel} 出现硬编码年份`).not.toMatch(yearPattern);
    }
  });

  it('不得出现具体剧本/人物/商品/产业带字面量', () => {
    const contentLiterals = [
      'qiang',
      'chen',
      'su',
      'yiwu_sundries',
      'lfp_battery',
      'seed_fruit',
      'seed_craft',
      'seed_tea',
      'npc_mentor',
      'cameo_guest',
      'belt_alpha',
      'belt_beta',
      'belt_gamma',
      'veh_pack',
      'veh_van',
      'act_1',
      'CN',
    ];
    const quotedLiteralPattern = new RegExp(
      `['"\`](?:${contentLiterals.map((item) => item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})['"\`]`
    );
    for (const source of engineSources) {
      expect(source.code, `${source.rel} 出现硬编码内容 ID`).not.toMatch(quotedLiteralPattern);
    }
  });

  it('引擎不导入任何剧本内容包（src/content）', () => {
    for (const source of engineSources) {
      expect(source.code, `${source.rel} 直接依赖了 content 层`).not.toMatch(
        /from\s+['"][^'"]*\/content\//
      );
    }
  });
});
