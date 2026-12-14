import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const errors = [];

function walkFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function stripGdComments(source) {
  return source.replace(/#.*$/gm, '');
}

// 1. Engine purity check (runs when src/engine/ exists)
const engineDir = path.join(ROOT, 'src', 'engine');
const engineFiles = walkFiles(engineDir, ['.ts', '.tsx']);
const forbiddenEnginePatterns = [
  /from\s+['"]react(?:-dom)?['"]/,
  /from\s+['"]maplibre-gl['"]/,
  /from\s+['"][^'"]*\.\.\/(?:ui|map|audio|components|styles)\//,
  /from\s+['"][^'"]*\/content\//,
  /\bwindow\s*\./,
  /\bdocument\s*\./,
  /\bMath\s*\.\s*random\s*\(/,
  /\bDate\s*\.\s*now\s*\(/,
  /\b(?:2000|2001|2005|2020)\b/,
  /['"`](?:qiang|chen|su|yiwu_sundries|lfp_battery|seed_fruit|seed_craft|seed_tea|npc_mentor|cameo_guest|belt_alpha|belt_beta|belt_gamma|veh_pack|veh_van|act_1|CN)['"`]/,
];

for (const file of engineFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const code = stripComments(fs.readFileSync(file, 'utf8'));
  for (const rx of forbiddenEnginePatterns) {
    if (rx.test(code)) {
      errors.push(`[引擎纯净度违规] ${rel} 命中禁止规则 ${rx}`);
    }
  }
}

// 1b. Godot 4 core engine purity check (godot/scripts/core/)
const gdCoreDir = path.join(ROOT, 'godot', 'scripts', 'core');
const gdCoreFiles = walkFiles(gdCoreDir, ['.gd']);
const forbiddenGdCorePatterns = [
  /^\s*extends\s+(?:Node|Node2D|Node3D|Control|CanvasItem|SceneTree)\b/m,
  /\bget_tree\s*\(/,
  /\b(?:DisplayServer|RenderingServer|AudioServer|Input)\s*\./,
  /\bTime\s*\.\s*get_(?:unix_time|ticks)/,
  /(?<!\.)\b(?:randf|randi|randf_range|randi_range|randomize)\s*\(/,
  /(?:preload|load)\s*\(\s*['"]res:\/\/scenes\//,
  /\b(?:2000|2001|2005|2020)\b/,
  /['"](?:qiang|chen|su|yiwu_sundries|lfp_battery|seed_fruit|seed_craft|seed_tea|npc_mentor|cameo_guest|belt_alpha|belt_beta|belt_gamma|veh_pack|veh_van|act_1|CN)['"]/,
];

for (const file of gdCoreFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const code = stripGdComments(fs.readFileSync(file, 'utf8'));
  for (const rx of forbiddenGdCorePatterns) {
    if (rx.test(code)) {
      errors.push(`[Godot 核心纯净度违规] ${rel} 命中禁止规则 ${rx}`);
    }
  }
}

// 1c. Godot pixel directory guard (no lossy JPEG inside godot/assets/pixel/)
const gdPixelDir = path.join(ROOT, 'godot', 'assets', 'pixel');
const gdBadPixelImages = walkFiles(gdPixelDir, ['.jpg', '.jpeg']);
for (const bad of gdBadPixelImages) {
  const rel = path.relative(ROOT, bad).replace(/\\/g, '/');
  errors.push(`[像素资产格式违规] ${rel} 禁止使用有损 JPG/JPEG，请改为无损 PNG`);
}

// 2. Geo base integrity check (public/data/towns-cn.json)
const cnGeoPath = path.join(ROOT, 'public', 'data', 'towns-cn.json');
let cnTownCount = 0;
if (!fs.existsSync(cnGeoPath)) {
  errors.push('[地理底库缺失] 缺少 public/data/towns-cn.json');
} else {
  try {
    const parsed = JSON.parse(fs.readFileSync(cnGeoPath, 'utf8'));
    const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.towns) ? parsed.towns : [];
    cnTownCount = rows.length;
    if (cnTownCount < 2000) {
      errors.push(`[地理底库异常] public/data/towns-cn.json 城镇数量异常 (${cnTownCount} < 2000)`);
    }
  } catch (err) {
    errors.push(`[地理底库解析失败] public/data/towns-cn.json: ${err.message}`);
  }
}

// 3. Asset format & size ceiling (public/assets/ <= 400 KB; no unoptimized raw PNG/JPG)
const MAX_ASSET_BYTES = 400 * 1024;
const assetsDir = path.join(ROOT, 'public', 'assets');
const allowedAssetExts = ['.webp', '.svg', '.gif'];
const allAssetImages = walkFiles(assetsDir, ['.webp', '.svg', '.gif', '.png', '.jpg', '.jpeg']);
for (const assetFile of allAssetImages) {
  const rel = path.relative(ROOT, assetFile).replace(/\\/g, '/');
  const lower = assetFile.toLowerCase();
  if (!allowedAssetExts.some((ext) => lower.endsWith(ext))) {
    errors.push(`[资产格式违规] ${rel} 应先经 scripts/process_art.py 或 gen_art.py 转为 .webp/.svg/.gif 后再入库`);
  }
  const size = fs.statSync(assetFile).size;
  if (size > MAX_ASSET_BYTES) {
    errors.push(`[资产体积超限] ${rel} 为 ${Math.round(size / 1024)} KB（上限 400 KB）`);
  }
}

// 4. Secret tracking guard
if (fs.existsSync(path.join(ROOT, '.git'))) {
  try {
    const trackedSecrets = execFileSync(
      'git',
      ['ls-files', '--', '.secrets', '.env', '.env.local'],
      { cwd: ROOT, encoding: 'utf8' }
    ).trim();
    if (trackedSecrets) {
      errors.push(`[凭证安全违规] 以下敏感文件已被 Git 追踪：\n${trackedSecrets}`);
    }
  } catch (err) {
    errors.push(`[凭证检查异常] git ls-files 执行失败：${err.message}`);
  }
}

if (errors.length > 0) {
  console.error('❌ 仓库静态门禁检查失败：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

console.log(
  `✅ check_repo passed: ts-engine=${engineFiles.length} pure | gd-core=${gdCoreFiles.length} pure | towns-cn=${cnTownCount} | web-assets=${allAssetImages.length} ok (<= 400KB) | no tracked secrets`
);
