import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const getArg = (flag, def = '') => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
};

const explicitUrl = getArg('--url', '');
const port = Number(getArg('--port', '4179'));
const outDir = path.resolve(ROOT, getArg('--out-dir', '.local-evidence/smoke'));

async function loadPlaywright() {
  const candidates = [];
  if (process.env.PLAYWRIGHT_MODULE_PATH) {
    candidates.push(process.env.PLAYWRIGHT_MODULE_PATH);
  }
  try {
    return await import('playwright');
  } catch {
    // Fallback to shared local installation
  }
  candidates.push('D:/MMM/工具区/pw/node_modules/playwright/index.mjs');
  for (const cand of candidates) {
    if (cand && fs.existsSync(cand)) {
      return await import(pathToFileURL(cand).href);
    }
  }
  return null;
}

function findLocalChromiumExecutable(chromium, headless = true) {
  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) return undefined;
  } catch {
    // Ignore default lookup failures
  }
  const base = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright');
  if (!fs.existsSync(base)) return undefined;
  const dirs = fs.readdirSync(base).sort().reverse();
  if (headless) {
    for (const d of dirs) {
      if (!d.startsWith('chromium_headless_shell-')) continue;
      const p = path.join(base, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
      if (fs.existsSync(p)) return p;
    }
  }
  for (const d of dirs) {
    if (!d.startsWith('chromium-')) continue;
    const p = path.join(base, d, 'chrome-win64', 'chrome.exe');
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function waitForHttp(url, timeoutMs = 15000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const ping = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) resolve();
        else retry();
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) {
        reject(new Error(`Preview server timeout after ${timeoutMs}ms: ${url}`));
      } else {
        setTimeout(ping, 250);
      }
    };
    ping();
  });
}

function killProcessTree(proc) {
  if (!proc || proc.pid == null) return;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      // Ignore already exited
    }
  } else {
    try {
      proc.kill('SIGTERM');
    } catch {
      // Ignore
    }
  }
}

const pw = await loadPlaywright();
if (!pw?.chromium) {
  console.error('❌ 未找到 Playwright。请安装依赖或设置环境变量 PLAYWRIGHT_MODULE_PATH（默认兼容 D:/MMM/工具区/pw）。');
  process.exit(2);
}

let previewProc = null;
const baseUrl = explicitUrl || `http://127.0.0.1:${port}/`;

try {
  if (!explicitUrl) {
    const distHtml = path.join(ROOT, 'dist', 'index.html');
    if (!fs.existsSync(distHtml)) {
      console.error('❌ 缺少 dist/index.html（Phase 0 尚未建前端或未运行 pnpm run build）。');
      process.exit(2);
    }
    const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    previewProc = spawn(
      process.execPath,
      [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    await waitForHttp(baseUrl);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const executablePath = findLocalChromiumExecutable(pw.chromium, true);
  const browser = await pw.chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  try {
    // 1. Desktop 1280x720 flow
    const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await deskCtx.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[desktop] ${msg.text()}`);
    });
    page.on('pageerror', (err) => pageErrors.push(`[desktop] ${String(err)}`));
    page.on('response', (res) => {
      if (res.status() >= 400) failedRequests.push(`[desktop] ${res.status()} ${res.url()}`);
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1000);

    // Optional Phase 0/1 hometown modal auto-start if present
    let started = false;
    const searchInputs = await page.locator('dialog input[type="search"], dialog input[type="text"], input').all();
    for (const inp of searchInputs) {
      const ph = (await inp.getAttribute('placeholder')) || '';
      if (ph.includes('搜索') || ph.includes('Search') || ph.includes('镇') || ph.includes('城')) {
        await inp.fill('天门');
        await page.waitForTimeout(450);
        const tianmenBtn = page.locator('button', { hasText: '天门' }).first();
        if (await tianmenBtn.count()) {
          await tianmenBtn.click();
          started = true;
          break;
        }
      }
    }

    await page.waitForTimeout(700);
    for (let i = 0; i < 6; i++) {
      const skipBtn = page.locator('button', { hasText: /跳过|Skip|出发|启程|踏上|进入|开始/ }).first();
      if (await skipBtn.count()) {
        await skipBtn.click().catch(() => {});
        await page.waitForTimeout(350);
      } else {
        break;
      }
    }

    await page.waitForTimeout(900);
    const desktopShot = path.join(outDir, 'desktop-main.png');
    await page.screenshot({ path: desktopShot });
    const title = await page.title();
    const canvasCount = await page.locator('canvas').count();
    const savedOriginState = await page.evaluate(() => ({ ...localStorage }));
    await deskCtx.close();

    // 2. Mobile 390x844 responsive overflow check
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await mobCtx.addInitScript((entries) => {
      for (const [k, v] of Object.entries(entries)) {
        try {
          window.localStorage.setItem(k, v);
        } catch {}
      }
    }, savedOriginState);

    const mobPage = await mobCtx.newPage();
    mobPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[mobile] ${msg.text()}`);
    });
    mobPage.on('pageerror', (err) => pageErrors.push(`[mobile] ${String(err)}`));
    mobPage.on('response', (res) => {
      if (res.status() >= 400) failedRequests.push(`[mobile] ${res.status()} ${res.url()}`);
    });

    await mobPage.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await mobPage.waitForTimeout(1000);
    const dims = await mobPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    const mobileShot = path.join(outDir, 'mobile-main.png');
    await mobPage.screenshot({ path: mobileShot });
    await mobCtx.close();

    const mobileOverflowPx = Math.max(0, dims.scrollWidth - dims.innerWidth);
    const report = {
      url: baseUrl,
      title,
      autoStartedHometown: started,
      canvasCount,
      mobileScrollWidth: dims.scrollWidth,
      mobileInnerWidth: dims.innerWidth,
      mobileOverflowPx,
      consoleErrorCount: consoleErrors.length,
      consoleErrors,
      pageErrorCount: pageErrors.length,
      pageErrors,
      failedRequestCount: failedRequests.length,
      failedRequests,
      screenshots: {
        desktop: path.relative(ROOT, desktopShot).replace(/\\/g, '/'),
        mobile: path.relative(ROOT, mobileShot).replace(/\\/g, '/'),
      },
    };

    const reportPath = path.join(outDir, 'report.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(JSON.stringify(report, null, 2));

    if (
      consoleErrors.length > 0 ||
      pageErrors.length > 0 ||
      failedRequests.length > 0 ||
      mobileOverflowPx > 1
    ) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
} finally {
  killProcessTree(previewProc);
}
