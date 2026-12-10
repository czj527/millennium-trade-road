import type React from 'react';
import { useMemo, useState } from 'react';
import { soundEngine, type SfxName } from '../../audio/soundEngine';
import type { IconId } from '../../ui/contracts';
import { GameIcon } from '../../ui/components/Icons';
import type { ArtPlateItem } from './FilterLabTab';

export interface PublicAssetItem {
  path: string;
  ext: string;
  bytes: number;
}

const ALL_ICON_IDS: readonly IconId[] = [
  'seed_fruit_icon', 'seed_craft_icon', 'seed_tea_icon', 'veh_pack_icon', 'veh_van_icon',
  'icon_portrait_mentor', 'icon_portrait_guest', 'map_pin', 'fog', 'rumor', 'compass',
  'calendar', 'weather_sun', 'weather_rain', 'weather_storm', 'weather_snow', 'weather_wind',
  'cargo', 'coin', 'scale', 'phone', 'signal', 'battery', 'mail', 'stamp', 'home', 'car',
  'heart', 'chronicle', 'route', 'sound_on', 'sound_off', 'fast_forward', 'reset', 'close',
  'check', 'warn', 'arrow_right', 'clock', 'spark', 'search', 'menu', 'user', 'shield',
  'chevron_up', 'chevron_down', 'skip',
];

const ALL_SFX: ReadonlyArray<{ id: SfxName; labelZh: string; sceneZh: string }> = [
  { id: 'click', labelZh: '轻按点击', sceneZh: '按钮 / 页签切换' },
  { id: 'paper', labelZh: '翻页纸声', sceneZh: '切换城账 / 展开卷宗' },
  { id: 'buy', labelZh: '进货成交', sceneZh: '买入货物扣款' },
  { id: 'sell', labelZh: '出手落袋', sceneZh: '卖出货物入账' },
  { id: 'travel_start', labelZh: '启程出发', sceneZh: '沿国道/省道动身' },
  { id: 'travel_arrive', labelZh: '抵城停靠', sceneZh: '抵达目标城镇' },
  { id: 'sms', labelZh: '随身机短信', sceneZh: '普通商讯 / 好友来信' },
  { id: 'new_year', labelZh: '新春拜年铃', sceneZh: '岁末跨年贺信' },
  { id: 'event', labelZh: '沿途见闻提示', sceneZh: '事件弹窗出现' },
  { id: 'upgrade', labelZh: '换车 / 置业', sceneZh: '载具升级或里程碑' },
  { id: 'chronicle', labelZh: '五年纪事翻卷', sceneZh: '封存并打开幕末回顾' },
  { id: 'error', labelZh: '操作受阻', sceneZh: '超载 / 资金不足 / 禁用' },
];

function sizeBadge(bytes: number): { cls: string; label: string } {
  const kb = bytes / 1024;
  if (kb > 400) return { cls: 'st-chip st-chip--danger', label: '超门禁 (>400KB)' };
  if (kb > 250) return { cls: 'st-chip st-chip--warn', label: '接近上限 (>250KB)' };
  if (kb > 80) return { cls: 'st-chip st-chip--info', label: '插画档 (≤250KB)' };
  return { cls: 'st-chip st-chip--ok', label: '图标/立绘档 (≤80KB)' };
}

export const AssetsAudioTab: React.FC<{
  publicAssets: PublicAssetItem[];
  plates: ArtPlateItem[];
  assetsError: string | null;
  onCopyText: (text: string, okHint: string) => void;
}> = ({ publicAssets, plates, assetsError, onCopyText }) => {
  const [iconQuery, setIconQuery] = useState<string>('');
  const [iconSize, setIconSize] = useState<number>(24);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  const filteredIcons = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    return q ? ALL_ICON_IDS.filter((id) => id.toLowerCase().includes(q)) : ALL_ICON_IDS;
  }, [iconQuery]);

  const handlePlaySfx = (id: SfxName) => {
    if (soundEngine.isMuted()) {
      soundEngine.setMuted(false);
      setMuted(false);
    }
    soundEngine.unlock();
    soundEngine.play(id);
  };

  return (
    <div className="st-section-gap">
      <section className="st-card" aria-label="WebAudio 音效试听台">
        <div className="st-toolbar">
          <h2 style={{ margin: 0, fontFamily: 'var(--st-serif)', fontSize: '1.05rem' }}>
            WebAudio 合成音效试听（{ALL_SFX.length} 枚）
          </h2>
          <div className="st-toolbar__spacer">
            <button
              type="button"
              className="st-btn st-btn--sm"
              onClick={() => setMuted(soundEngine.toggleMute())}
            >
              {muted ? '当前已静音（点此解除）' : '静音'}
            </button>
          </div>
        </div>
        <div className="st-sfx-grid">
          {ALL_SFX.map((sfx) => (
            <button
              key={sfx.id}
              type="button"
              className="st-sfx-btn"
              onClick={() => handlePlaySfx(sfx.id)}
            >
              <strong>{sfx.labelZh}</strong>
              <span className="st-mono st-muted">{sfx.id}</span>
              <span className="st-muted">{sfx.sceneZh}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="st-card" aria-label="正式静态资产体积检查">
        <div className="st-toolbar">
          <h2 style={{ margin: 0, fontFamily: 'var(--st-serif)', fontSize: '1.05rem' }}>
            public/assets/ 正式资源体检（{publicAssets.length} 个）
          </h2>
          <span className="st-muted">红线：仅接受 .webp / .svg / .gif，硬上限 400 KB</span>
        </div>
        {assetsError ? (
          <p className="st-muted">{assetsError}</p>
        ) : publicAssets.length === 0 ? (
          <p className="st-muted">
            当前 <code>public/assets/</code> 为空（0 张成品位图）。下方列出本地忽略目录{' '}
            <code>.local-evidence/art-direction/</code> 中的 {plates.length} 张原始定调样片（入库前须经{' '}
            <code>scripts/process_art.py</code> 转 WebP）。
          </p>
        ) : (
          <table className="st-asset-table">
            <thead>
              <tr>
                <th>路径</th>
                <th>格式</th>
                <th>体积</th>
                <th>档位评估</th>
              </tr>
            </thead>
            <tbody>
              {publicAssets.map((f) => {
                const badge = sizeBadge(f.bytes);
                return (
                  <tr key={f.path}>
                    <td className="st-mono">{f.path}</td>
                    <td className="st-mono">{f.ext}</td>
                    <td className="st-mono">{(f.bytes / 1024).toFixed(1)} KB</td>
                    <td>
                      <span className={badge.cls}>{badge.label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {plates.length > 0 && (
          <div style={{ marginBlockStart: '0.85rem' }}>
            <div className="st-muted" style={{ marginBlockEnd: '0.45rem' }}>
              本机待筛选定调原图（未入库，不计入门禁）：
            </div>
            <table className="st-asset-table">
              <thead>
                <tr>
                  <th>文件名</th>
                  <th>原始体积（JPEG）</th>
                  <th>目标入库档位</th>
                </tr>
              </thead>
              <tbody>
                {plates.map((p) => (
                  <tr key={p.name}>
                    <td className="st-mono">{p.name}</td>
                    <td className="st-mono">{(p.bytes / 1024).toFixed(1)} KB</td>
                    <td className="st-muted">{p.name.includes('portrait') ? 'WebP ≤ 80 KB' : 'WebP ≤ 250 KB'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="st-card" aria-label="内联矢量图标库">
        <div className="st-toolbar">
          <h2 style={{ margin: 0, fontFamily: 'var(--st-serif)', fontSize: '1.05rem' }}>
            手工 SVG 图标库（{filteredIcons.length} / {ALL_ICON_IDS.length} · 点击复制 ID）
          </h2>
          <div className="st-toolbar__spacer">
            <input
              type="search"
              className="st-input"
              placeholder="筛选图标 ID…"
              aria-label="筛选图标 ID"
              value={iconQuery}
              onChange={(e) => setIconQuery(e.target.value)}
            />
            {[16, 24, 36].map((sz) => (
              <button
                key={sz}
                type="button"
                className={`st-btn st-btn--sm ${iconSize === sz ? 'st-btn--active' : ''}`}
                onClick={() => setIconSize(sz)}
              >
                {sz}px
              </button>
            ))}
          </div>
        </div>
        <div className="st-icon-grid">
          {filteredIcons.map((id) => (
            <button
              key={id}
              type="button"
              className="st-icon-tile"
              onClick={() => onCopyText(id, `已复制图标 ID：${id}`)}
            >
              <GameIcon id={id} size={iconSize} />
              <span>{id}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
