/**
 * 随身机抽屉：2000–2005 诺基亚式单色绿底液晶直板机
 * - data-phone-era 驱动外壳/屏幕皮肤，后续彩屏、智能机仅需追加 CSS token
 * - 通讯录严守隐私红线：只展示定性交情档位印章，零数值、零百分比、零进度条
 * - 严禁系统原生 Emoji
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { CalendarState, PhoneMessageRecord, PublicNpcContactView } from '../../types/state';
import type { PhoneDeviceEra } from '../../types/scenario';
import type { PhoneTab } from '../contracts';
import { formatCurrency, formatTrustTierZh, mapPortraitToIconId } from '../contracts';
import { GameIcon } from './Icons';
import '../../styles/phone.css';

export interface PhoneDrawerProps {
  open: boolean;
  activeTab: PhoneTab;
  onTabChange: (tab: PhoneTab) => void;
  onClose: () => void;
  phoneDevice: PhoneDeviceEra;
  calendar: CalendarState;
  messages: PhoneMessageRecord[];
  contacts: PublicNpcContactView[];
  senderNameMap: Record<string, string>;
  onMarkRead: (uid: string) => void;
  onUseFavor: (npcId: string) => void;
  onRepayLoan: (npcId: string, amount: number) => void;
  playerCash: number;
  currencySymbol: string;
  disabled?: boolean;
}

const TAB_ORDER: readonly PhoneTab[] = ['inbox', 'contacts', 'news'];
const TAB_LABELS: Record<PhoneTab, string> = {
  inbox: '短信',
  contacts: '通讯录',
  news: '商讯',
};

const ERA_CARRIER: Record<PhoneDeviceEra, string> = {
  pager_bw: '随身机 · 寻呼网',
  color_sms_qq: '彩屏机 · 移动网',
  smartphone_wechat: '智能机 · 数据网',
  fullscreen_radar: '全面屏 · 高速网',
};

const ERA_MODEL: Record<PhoneDeviceEra, string> = {
  pager_bw: 'MTR-2000',
  color_sms_qq: 'MTR-2006',
  smartphone_wechat: 'MTR-2011',
  fullscreen_radar: 'MTR-2016',
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

function dateKey(d: { year: number; month: number; day: number }): number {
  return d.year * 10000 + d.month * 100 + d.day;
}

/** 新到在前；同日按入箱顺序倒序 */
function sortNewestFirst(list: PhoneMessageRecord[]): PhoneMessageRecord[] {
  return list
    .map((msg, idx) => ({ msg, idx }))
    .sort((a, b) => dateKey(b.msg.sentAt) - dateKey(a.msg.sentAt) || b.idx - a.idx)
    .map((entry) => entry.msg);
}

function resolveSender(senderId: string, map: Record<string, string>): string {
  if (map[senderId]) return map[senderId];
  if (senderId === 'system_press') return '商讯社';
  return '陌生号码';
}

interface MessageListProps {
  items: PhoneMessageRecord[];
  senderNameMap: Record<string, string>;
  onMarkRead: (uid: string) => void;
  emptyTitle: string;
  emptyHint: string;
  variant: 'inbox' | 'news';
}

const MessageList: React.FC<MessageListProps> = ({ items, senderNameMap, onMarkRead, emptyTitle, emptyHint, variant }) => {
  const [expandedUid, setExpandedUid] = useState<string | null>(null);

  if (items.length === 0) {
    return (
      <div className="mtr-phone-empty">
        <GameIcon id={variant === 'news' ? 'rumor' : 'mail'} size={28} />
        <p className="mtr-phone-empty-title">{emptyTitle}</p>
        <p className="mtr-phone-empty-hint">{emptyHint}</p>
      </div>
    );
  }

  return (
    <ul className="mtr-phone-list" role="list">
      {items.map((msg) => {
        const expanded = expandedUid === msg.uid;
        const isNewYear = msg.channel === 'new_year';
        const sender = resolveSender(msg.senderId, senderNameMap);
        const headline = msg.titleZh ?? msg.bodyZh;
        return (
          <li key={msg.uid} className="mtr-phone-msg-item">
            <button
              type="button"
              className={[
                'mtr-phone-msg',
                msg.read ? 'is-read' : 'is-unread',
                expanded ? 'is-expanded' : '',
                isNewYear ? 'is-new-year' : '',
              ].join(' ').trim()}
              aria-expanded={expanded}
              onClick={() => {
                setExpandedUid(expanded ? null : msg.uid);
                if (!msg.read) onMarkRead(msg.uid);
              }}
            >
              {isNewYear ? <span className="mtr-phone-ny-banner">新春贺信</span> : null}
              <span className="mtr-phone-msg-head">
                <span className="mtr-phone-dot" aria-label={msg.read ? '已读' : '未读'} />
                <span className="mtr-phone-msg-sender">{sender}</span>
                <span className="mtr-phone-msg-date">
                  {pad2(msg.sentAt.month)}.{pad2(msg.sentAt.day)}
                </span>
              </span>
              {expanded ? (
                <span className="mtr-phone-msg-body">
                  {msg.titleZh ? <strong className="mtr-phone-msg-title">{msg.titleZh}</strong> : null}
                  <span className="mtr-phone-msg-text">{msg.bodyZh}</span>
                  <span className="mtr-phone-msg-stamp">
                    {msg.sentAt.year}.{pad2(msg.sentAt.month)}.{pad2(msg.sentAt.day)}
                  </span>
                </span>
              ) : (
                <span className="mtr-phone-msg-preview">{headline}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
};

interface ContactListProps {
  contacts: PublicNpcContactView[];
  onUseFavor: (npcId: string) => void;
  onRepayLoan: (npcId: string, amount: number) => void;
  playerCash: number;
  currencySymbol: string;
  disabled: boolean;
}

function favorStatus(c: PublicNpcContactView): { text: string; ready: boolean } {
  if (!c.met) return { text: '未结识', ready: false };
  if (c.favorSkill.cooldownDays > 0) return { text: `冷却 ${c.favorSkill.cooldownDays} 天`, ready: false };
  if (!c.favorSkill.unlocked || !c.favorSkill.canUse) return { text: '尚欠火候', ready: false };
  return { text: '可托付', ready: true };
}

const ContactList: React.FC<ContactListProps> = ({ contacts, onUseFavor, onRepayLoan, playerCash, currencySymbol, disabled }) => {
  if (contacts.length === 0) {
    return (
      <div className="mtr-phone-empty">
        <GameIcon id="user" size={28} />
        <p className="mtr-phone-empty-title">通讯录还空着</p>
        <p className="mtr-phone-empty-hint">多跑几个码头，自然会有人留下号码。</p>
      </div>
    );
  }

  return (
    <ul className="mtr-phone-list" role="list">
      {contacts.map((c) => {
        const status = favorStatus(c);
        const canFavor = c.met && c.favorSkill.canUse && !disabled;
        const balance = Math.max(0, Math.round(c.friendLoanBalance));
        const cash = Math.max(0, Math.floor(playerCash));
        const half = Math.ceil(balance / 2);
        const partialAmount = cash >= half ? half : cash;
        return (
          <li key={c.npcId} className={`mtr-phone-contact${c.met ? '' : ' is-unmet'}`}>
            <div className="mtr-phone-contact-head">
              <span className="mtr-phone-portrait">
                <GameIcon id={mapPortraitToIconId(c.portraitPath)} size={34} strokeWidth={1.4} />
              </span>
              <span className="mtr-phone-contact-id">
                <span className="mtr-phone-contact-name">{c.met ? c.nameZh : `${c.nameZh}（未结识）`}</span>
                <span className="mtr-phone-contact-role">{c.archetypeLabelZh}</span>
              </span>
              <span className={`mtr-phone-tier mtr-phone-tier--${c.trustTier}`}>{formatTrustTierZh(c.trustTier)}</span>
            </div>

            <div className="mtr-phone-favor">
              <div className="mtr-phone-favor-text">
                <span className="mtr-phone-favor-name">{c.favorSkill.nameZh}</span>
                <span className="mtr-phone-favor-desc">{c.favorSkill.descZh}</span>
              </div>
              <div className="mtr-phone-favor-actions">
                <span className={`mtr-phone-tag${status.ready ? ' is-ready' : ''}`}>{status.text}</span>
                <button
                  type="button"
                  className="mtr-phone-key"
                  disabled={!canFavor}
                  onClick={() => onUseFavor(c.npcId)}
                >
                  托人办事
                </button>
              </div>
            </div>

            {balance > 0 ? (
              <div className="mtr-phone-loan">
                <span className="mtr-phone-loan-text">
                  尚欠 <strong>{formatCurrency(balance, currencySymbol)}</strong>
                </span>
                <span className="mtr-phone-loan-actions">
                  {cash > 0 && cash < balance ? (
                    <button
                      type="button"
                      className="mtr-phone-key mtr-phone-key--ghost"
                      disabled={disabled}
                      onClick={() => onRepayLoan(c.npcId, partialAmount)}
                    >
                      {partialAmount === half ? '还一半' : `先还 ${formatCurrency(partialAmount, currencySymbol)}`}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="mtr-phone-key"
                    disabled={disabled || cash < balance}
                    onClick={() => onRepayLoan(c.npcId, balance)}
                  >
                    还清借款
                  </button>
                </span>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};

export const PhoneDrawer: React.FC<PhoneDrawerProps> = ({
  open,
  activeTab,
  onTabChange,
  onClose,
  phoneDevice,
  calendar,
  messages,
  contacts,
  senderNameMap,
  onMarkRead,
  onUseFavor,
  onRepayLoan,
  playerCash,
  currencySymbol,
  disabled = false,
}) => {
  const bodyRef = useRef<HTMLElement | null>(null);

  // 引擎会原地 push / 改 read，数组引用不变：每次渲染直接重算，不做引用缓存
  const inboxItems = sortNewestFirst(messages.filter((m) => m.channel !== 'news'));
  const newsItems = sortNewestFirst(messages.filter((m) => m.channel === 'news'));
  const inboxUnread = inboxItems.reduce((n, m) => n + (m.read ? 0 : 1), 0);
  const newsUnread = newsItems.reduce((n, m) => n + (m.read ? 0 : 1), 0);

  const cycleTab = useCallback(() => {
    const idx = TAB_ORDER.indexOf(activeTab);
    onTabChange(TAB_ORDER[(idx + 1) % TAB_ORDER.length]);
  }, [activeTab, onTabChange]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    bodyRef.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const carrier = ERA_CARRIER[phoneDevice] ?? ERA_CARRIER.pager_bw;
  const model = ERA_MODEL[phoneDevice] ?? ERA_MODEL.pager_bw;
  const compactDate = `${calendar.year}.${pad2(calendar.month)}.${pad2(calendar.day)}`;
  const unreadFor = (tab: PhoneTab): number => (tab === 'inbox' ? inboxUnread : tab === 'news' ? newsUnread : 0);

  return (
    <div className="mtr-phone-layer" data-phone-era={phoneDevice}>
      <div className="mtr-phone-backdrop" onClick={onClose} aria-hidden="true" />
      <section
        ref={bodyRef}
        className="mtr-phone-body"
        role="dialog"
        aria-modal="true"
        aria-label="随身机"
        tabIndex={-1}
      >
        <div className="mtr-phone-antenna" aria-hidden="true" />
        <header className="mtr-phone-crown" aria-hidden="true">
          <span className="mtr-phone-speaker">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="mtr-phone-model">{model}</span>
        </header>

        <div className="mtr-phone-bezel">
          <div className="mtr-phone-lcd">
            <div className="mtr-phone-status">
              <GameIcon id="signal" size={13} strokeWidth={1.6} label="信号" />
              <span className="mtr-phone-carrier">{carrier}</span>
              <span className="mtr-phone-date">{compactDate}</span>
              <GameIcon id="battery" size={15} strokeWidth={1.6} label="电量" />
            </div>

            <nav className="mtr-phone-tabs" role="tablist" aria-label="随身机功能">
              {TAB_ORDER.map((tab) => {
                const unread = unreadFor(tab);
                const selected = tab === activeTab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className={`mtr-phone-tab${selected ? ' is-active' : ''}`}
                    onClick={() => onTabChange(tab)}
                  >
                    {TAB_LABELS[tab]}
                    {unread > 0 ? <span className="mtr-phone-tab-badge">{unread > 9 ? '9+' : unread}</span> : null}
                  </button>
                );
              })}
            </nav>

            <div className="mtr-phone-screen" role="tabpanel" aria-label={TAB_LABELS[activeTab]}>
              {activeTab === 'inbox' ? (
                <MessageList
                  key="inbox"
                  variant="inbox"
                  items={inboxItems}
                  senderNameMap={senderNameMap}
                  onMarkRead={onMarkRead}
                  emptyTitle="收件箱空空"
                  emptyHint="还没人给你发短信，先跑一趟买卖吧。"
                />
              ) : null}
              {activeTab === 'contacts' ? (
                <ContactList
                  contacts={contacts}
                  onUseFavor={onUseFavor}
                  onRepayLoan={onRepayLoan}
                  playerCash={playerCash}
                  currencySymbol={currencySymbol}
                  disabled={disabled}
                />
              ) : null}
              {activeTab === 'news' ? (
                <MessageList
                  key="news"
                  variant="news"
                  items={newsItems}
                  senderNameMap={senderNameMap}
                  onMarkRead={onMarkRead}
                  emptyTitle="暂无商讯"
                  emptyHint="行情风声一到，这里会第一时间响。"
                />
              ) : null}
            </div>

            <div className="mtr-phone-softbar" aria-hidden="true">
              <span>切换</span>
              <span className="mtr-phone-softbar-mid">{TAB_LABELS[activeTab]}</span>
              <span>合盖</span>
            </div>
          </div>
        </div>

        <footer className="mtr-phone-chin">
          <button type="button" className="mtr-phone-softkey" onClick={cycleTab} aria-label="切换功能页">
            <span className="mtr-phone-softkey-cap" />
          </button>
          <span className="mtr-phone-dpad" aria-hidden="true">
            <i className="mtr-phone-dpad-up" />
            <i className="mtr-phone-dpad-down" />
            <span className="mtr-phone-dpad-center" />
          </span>
          <button type="button" className="mtr-phone-softkey" onClick={onClose} aria-label="合盖">
            <span className="mtr-phone-softkey-cap" />
          </button>
        </footer>
      </section>
    </div>
  );
};

export default PhoneDrawer;
