import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { computeEraGrade, gradeToCssVars } from '../../styles/eraFilters';
import type { ScenarioPack } from '../../types/scenario';
import type { NewGameOptions } from '../../types/state';
import { formatCurrency } from '../contracts';
import { getEraScenePlate } from '../visualAssets';
import { GameIcon } from './Icons';

export interface StartModalProps {
  open: boolean;
  pack: ScenarioPack;
  onStart: (options: NewGameOptions) => void;
}

const TIER_SEAL_ZH: Record<1 | 2 | 3, string> = {
  1: '大埠',
  2: '县市',
  3: '集镇',
};

export const StartModal: React.FC<StartModalProps> = ({ open, pack, onStart }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const defaultTownId = pack.economy.defaultStartTownId;

  const [playerName, setPlayerName] = useState('');
  const [query, setQuery] = useState('');
  const [selectedTownId, setSelectedTownId] = useState<number>(defaultTownId);
  const [guardVisible, setGuardVisible] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    el.setAttribute('closedby', 'none');
    if (open) {
      setGuardVisible(false);
      setQuery('');
      setSelectedTownId(defaultTownId);
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [defaultTownId, open]);

  const loreMap = useMemo(
    () => new Map(pack.townsLore.map((lore) => [lore.townId, lore])),
    [pack.townsLore]
  );
  const beltMap = useMemo(
    () => new Map(pack.belts.map((belt) => [belt.id, belt.nameZh])),
    [pack.belts]
  );

  const defaultTownName =
    pack.townsGeo.find((t) => t.id === defaultTownId)?.nameZh ??
    pack.townsGeo[0]?.nameZh ??
    '默认起点';

  const normalizedQuery = query.trim().toLowerCase();
  const filteredTowns = useMemo(() => {
    if (!normalizedQuery) return pack.townsGeo;
    return pack.townsGeo.filter((town) => {
      const lore = loreMap.get(town.id);
      const beltZh = beltMap.get(town.belt) ?? '';
      return (
        town.nameZh.toLowerCase().includes(normalizedQuery) ||
        town.nameEn.toLowerCase().includes(normalizedQuery) ||
        town.adminRegion.toLowerCase().includes(normalizedQuery) ||
        beltZh.toLowerCase().includes(normalizedQuery) ||
        (lore?.localSpecialtyNameZh.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });
  }, [beltMap, loreMap, normalizedQuery, pack.townsGeo]);

  const effectiveTownId = filteredTowns.length === 0 ? defaultTownId : selectedTownId;
  const effectiveTownName =
    pack.townsGeo.find((t) => t.id === effectiveTownId)?.nameZh ?? defaultTownName;

  const handleCancel = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    setGuardVisible(true);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onStart({
      playerName: playerName.trim() || undefined,
      homeTownId: effectiveTownId,
    });
  };

  const spanText = `${pack.eraTimeline.startYear}–${pack.eraTimeline.endYear}`;
  const firstAct = pack.eraTimeline.acts[0];
  const heroPlate = getEraScenePlate(pack.eraTimeline.startYear);
  const heroGradeVars = useMemo(
    () => gradeToCssVars(computeEraGrade(pack.eraTimeline.startYear, { texturePreset: 'atlas', intensity: 0.72 })),
    [pack.eraTimeline.startYear]
  );

  return (
    <dialog
      ref={dialogRef}
      className="mtr-dialog mtr-dialog--start"
      aria-labelledby="mtr-start-title"
      onCancel={handleCancel}
    >
      {open && (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
        <div className="mtr-start-hero mtr-era-frame" style={heroGradeVars}>
          <img
            src={heroPlate.src}
            alt={heroPlate.altZh}
            className="mtr-start-hero__img mtr-era-frame__media"
            width={1280}
            height={720}
          />
          <div className="mtr-era-overlay" aria-hidden="true">
            <div className="mtr-era-overlay__tint" />
            <div className="mtr-era-overlay__paper" />
            <div className="mtr-era-overlay__grain" />
            <div className="mtr-era-overlay__vignette" />
          </div>
          <div className="mtr-start-hero__fade" aria-hidden="true" />
          <div className="mtr-start-hero__badge">
            <span className="mtr-tabular">{spanText}</span>
            <span>{heroPlate.captionZh}</span>
          </div>
        </div>

        <div className="mtr-dialog__header mtr-dialog__header--start">
          <div className="mtr-dialog__eyebrow">
            <span className="mtr-seal mtr-seal--jade">开卷启程</span>
            <span className="mtr-tabular">{pack.titleZh}</span>
          </div>
          <h1 id="mtr-start-title" className="mtr-dialog__title">
            千禧之梦<span className="mtr-dialog__title-tag">暂定</span>
          </h1>
          <p className="mtr-dialog__subtitle">
            {firstAct
              ? `${firstAct.titleZh}。揣着薄本从熟悉的县城动身，在跑商、天气与往来人事之间，慢慢走过那段喧嚣又踏实的岁月。`
              : '揣着微薄本钱从熟悉的县城动身，在跑商、天气与往来人事之间，走出属于自己的年代行商录。'}
          </p>
          <div className="mtr-start-meta">
            <span>
              舆图 {pack.townsGeo.length} 城 · 货类 {pack.commodities.length} 种
            </span>
            <span>
              本钱 {formatCurrency(pack.economy.startingCash, pack.economy.currencySymbol)}
            </span>
            <span>未访城镇隐去牌价</span>
          </div>
        </div>

        <div className="mtr-dialog__body">
          <div className="mtr-field">
            <label htmlFor="mtr-player-name" className="mtr-field__label">
              <span>掌柜名号</span>
              <span className="mtr-field__hint">选填，可留空</span>
            </label>
            <input
              id="mtr-player-name"
              type="text"
              className="mtr-input"
              maxLength={16}
              autoFocus
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="留空则沿用默认称呼"
            />
          </div>

          <div className="mtr-field">
            <label htmlFor="mtr-hometown-search" className="mtr-field__label">
              <span>择定启程故里</span>
              <span className="mtr-field__hint">当前将自「{effectiveTownName}」动身</span>
            </label>
            <div className="mtr-search-wrap">
              <GameIcon id="search" size={14} className="mtr-search-wrap__icon" />
              <input
                id="mtr-hometown-search"
                type="search"
                className="mtr-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索起点城镇名称或产区"
              />
            </div>

            {filteredTowns.length > 0 ? (
              <div className="mtr-hometown-grid" role="group" aria-label="可选起点城镇">
                {filteredTowns.map((town) => {
                  const lore = loreMap.get(town.id);
                  const beltZh = beltMap.get(town.belt) ?? town.belt;
                  const isSelected = town.id === selectedTownId;
                  return (
                    <button
                      key={town.id}
                      type="button"
                      className="mtr-hometown-option"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedTownId(town.id)}
                    >
                      <div className="mtr-hometown-option__top">
                        <span className="mtr-hometown-option__name">{town.nameZh}</span>
                        <span className={isSelected ? 'mtr-seal mtr-seal--seal' : 'mtr-badge'}>
                          {isSelected ? '已选' : TIER_SEAL_ZH[town.tier]}
                        </span>
                      </div>
                      <span className="mtr-hometown-option__spec">
                        {lore ? `${lore.localSpecialtyNameZh} · ${beltZh}` : beltZh}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mtr-hometown-fallback" role="status">
                <span>未找到匹配城镇，将从默认起点{defaultTownName}启程</span>
                <button
                  type="button"
                  className="mtr-btn mtr-btn--sm"
                  onClick={() => {
                    setQuery('');
                    setSelectedTownId(defaultTownId);
                  }}
                >
                  清空筛选
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mtr-dialog__footer">
          <span
            id="mtr-start-guard-hint"
            className={`mtr-dialog__guard-hint${guardVisible ? ' is-visible' : ''}`}
            aria-live="polite"
          >
            请先点按右侧「开始行程」立账启程
          </span>
          <button
            type="submit"
            className="mtr-btn mtr-btn--primary mtr-btn--lg"
            aria-describedby={guardVisible ? 'mtr-start-guard-hint' : undefined}
          >
            <span>开始行程</span>
            <GameIcon id="arrow_right" size={16} />
          </button>
        </div>
        </form>
      )}
    </dialog>
  );
};
