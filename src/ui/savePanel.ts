import { formatMoney as money } from '../core/balance';
import { exportSaveJson, importSaveJson, type ImportSaveResult } from '../core/save';
import type { PanelCtx, PanelModule } from './panelTypes';

const MAX_SAVE_IMPORT_BYTES = 1024 * 1024; // 1 MiB safety limit

function saveFilename(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `millennium-trade-road-v3-${yyyy}${mm}${dd}-${hh}${min}.json`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createSavePanel(): PanelModule {
  let hostEl: HTMLElement | null = null;
  let ctx: PanelCtx | null = null;
  let importOpen = false;
  let rawDraft = '';
  let lastResult: ImportSaveResult | null = null;

  function render() {
    if (!hostEl) return;

    let resultHtml = '';
    if (importOpen && lastResult) {
      if (lastResult.ok && lastResult.state) {
        const s = lastResult.state;
        const verTag = lastResult.migratedFrom
          ? `自 v${lastResult.migratedFrom} 迁移至 v3`
          : `v${s.schemaVersion}`;
        const offlineAmt = lastResult.receipt?.netEarned ?? 0;
        const offlineText = offlineAmt > 0 ? `+${money(offlineAmt)}` : '¥0';
        resultHtml = `
          <div class="pb-save-summary" role="status">
            <div class="pb-save-summary-row">
              <span class="pb-save-badge">${verTag}</span>
              <span class="pb-save-kv">现金 <strong class="pb-mono">${money(s.cash)}</strong></span>
              <span class="pb-save-kv">送达 <strong class="pb-mono">${s.deliveries}</strong></span>
              <span class="pb-save-kv">火箭 <strong class="pb-mono">${s.rocket.launches} 次</strong></span>
              <span class="pb-save-kv">离线补算 <strong class="pb-mono">${offlineText}</strong></span>
            </div>
            <div class="pb-save-summary-actions">
              <button type="button" class="btn-danger pb-btn-sm" data-save-act="confirm-import">覆盖当前进度…</button>
              <button type="button" class="btn-secondary pb-btn-sm" data-save-act="clear-result">清空校验</button>
            </div>
          </div>
        `;
      } else {
        const err = escapeHtml(lastResult.error ?? '存档格式无效，无法解析。');
        resultHtml = `
          <div class="pb-save-error" role="alert">
            校验未通过：${err}
          </div>
        `;
      }
    }

    hostEl.innerHTML = `
      <div class="pb-save-panel">
        <div class="pb-save-row">
          <button type="button" class="btn-secondary pb-btn-sm" data-save-act="copy">复制存档</button>
          <button type="button" class="btn-secondary pb-btn-sm" data-save-act="download">下载 .json</button>
          <button type="button" class="btn-secondary pb-btn-sm" data-save-act="toggle-import" aria-expanded="${String(importOpen)}">${importOpen ? '收起导入' : '导入存档…'}</button>
        </div>
        ${
          importOpen
            ? `
          <div class="pb-save-import">
            <label class="pb-save-label" for="pbSaveJsonInput">粘贴存档 JSON 或选择本地 .json 文件（兼容 v1 / v2 / v3）</label>
            <textarea id="pbSaveJsonInput" class="pb-save-textarea" rows="4" spellcheck="false" placeholder='{"schemaVersion":3,...}'>${escapeHtml(rawDraft)}</textarea>
            <div class="pb-save-import-tools">
              <label class="btn-secondary pb-btn-sm pb-file-btn">
                选择文件
                <input type="file" accept=".json,application/json" data-save-file hidden />
              </label>
              <button type="button" class="btn-primary pb-btn-sm" data-save-act="validate">校验</button>
            </div>
            ${resultHtml}
          </div>
        `
            : ''
        }
      </div>
    `;
  }

  function runValidate() {
    if (!ctx) return;
    const input = hostEl?.querySelector<HTMLTextAreaElement>('#pbSaveJsonInput');
    if (input) rawDraft = input.value;
    const trimmed = rawDraft.trim();
    if (!trimmed) {
      lastResult = { ok: false, error: '请先粘贴 JSON 内容或选择存档文件。' };
      render();
      return;
    }
    if (trimmed.length > MAX_SAVE_IMPORT_BYTES) {
      lastResult = { ok: false, error: '存档内容超过 1 MB 上限，请确认选择了正确的 JSON 存档。' };
      render();
      return;
    }
    lastResult = importSaveJson(trimmed, Date.now());
    render();
  }

  async function onClick(e: Event) {
    if (!ctx) return;
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-save-act]');
    if (!btn) return;
    const act = btn.dataset.saveAct;

    if (act === 'copy') {
      const json = exportSaveJson(ctx.state);
      try {
        await navigator.clipboard.writeText(json);
        ctx.notify('已复制 v3 存档 JSON');
      } catch {
        ctx.notify('剪贴板受限，请改用「下载 .json」');
      }
      return;
    }

    if (act === 'download') {
      const json = exportSaveJson(ctx.state);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = saveFilename();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      ctx.notify(`已导出 ${a.download}`);
      return;
    }

    if (act === 'toggle-import') {
      importOpen = !importOpen;
      if (!importOpen) lastResult = null;
      render();
      return;
    }

    if (act === 'validate') {
      runValidate();
      return;
    }

    if (act === 'clear-result') {
      lastResult = null;
      render();
      return;
    }

    if (act === 'confirm-import') {
      if (lastResult?.ok && lastResult.state) {
        ctx.requestImport(lastResult);
      }
    }
  }

  function onInput(e: Event) {
    const ta = e.target as HTMLTextAreaElement;
    if (ta && ta.id === 'pbSaveJsonInput') {
      rawDraft = ta.value;
    }
  }

  function onChange(e: Event) {
    const input = e.target as HTMLInputElement;
    if (!input || !input.matches('[data-save-file]') || !input.files?.[0]) return;
    const file = input.files[0];
    if (file.size > MAX_SAVE_IMPORT_BYTES) {
      lastResult = { ok: false, error: '存档文件过大（上限 1 MB），请确认选择了正确的 JSON 存档。' };
      render();
      input.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      rawDraft = typeof reader.result === 'string' ? reader.result : '';
      lastResult = importSaveJson(rawDraft.trim(), Date.now());
      render();
    };
    reader.onerror = () => {
      lastResult = { ok: false, error: '读取本地文件失败，请重试。' };
      render();
    };
    reader.readAsText(file, 'utf-8');
    input.value = '';
  }

  return {
    mount(host, nextCtx) {
      hostEl = host;
      ctx = nextCtx;
      hostEl.addEventListener('click', onClick);
      hostEl.addEventListener('input', onInput);
      hostEl.addEventListener('change', onChange);
      render();
    },
    update() {
      // Save panel stays stable across 1Hz ticks so textarea focus/selection is preserved.
    },
    unmount() {
      if (hostEl) {
        hostEl.removeEventListener('click', onClick);
        hostEl.removeEventListener('input', onInput);
        hostEl.removeEventListener('change', onChange);
        hostEl.innerHTML = '';
      }
      hostEl = null;
      ctx = null;
    },
  };
}
