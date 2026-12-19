import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { markBellSeen, useBellSeen } from '../../state/bellSeen';
import { navigate } from '../../state/route';
import { useUpdateBusy } from '../../state/updateBusy';
import { Bell, Close, Megaphone } from '../../ui/Icon';
import { MedalBadge } from '../medals/MedalBadge';
import { day, tierName } from '../medals/words';
import { lineLabel, modpackSummary } from '../news/newsRules';
import { NewsDialog } from '../news/NewsDialog';
import { bellKey, hasNew, seenUntil, type BellItem } from './bellRules';
import { dismissBellRow } from '../../state/bellDismissed';
import { RestartNow } from './RestartNow';
import { useBellFeed } from './useBellFeed';

type NewsItem = Extract<BellItem, { kind: 'news' }>;
type MedalItem = Extract<BellItem, { kind: 'medal' }>;

/** The bell in the title bar: a launcher update that is ready, the servers' news and the medals earned lately, in one
 *  panel under it. The blue "new" lamp, as on the brush, lights while something arrived since it was last opened, and
 *  opening it puts the lamp out. Flat title-bar key, never lit. */
export function NotificationBell() {
  const { t } = useTranslation();
  const items = useBellFeed();
  const seen = useBellSeen();
  const [open, setOpen] = useState(false);
  const [news, setNews] = useState<{ invite: string; name: string } | null>(null);
  const [newsOpen, setNewsOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const key = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const newId = useId();
  const fresh = !open && hasNew(items, seen);
  const ready = items.find((i) => i.kind === 'update')?.version ?? null;

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) key.current?.focus();
  };

  const toggle = () => {
    if (open) return close(false);
    markBellSeen(seenUntil(items, Date.now()), ready);
    setOpen(true);
  };

  // A press anywhere outside the bell and its panel closes it, leaving focus where the press put it.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // The keyboard goes into the panel: its first key, or the panel itself when it has none.
  useEffect(() => {
    if (!open) return;
    const first = panel.current?.querySelector<HTMLElement>('button:not(:disabled)');
    (first ?? panel.current)?.focus();
  }, [open]);

  // What arrives while the panel is open (a news read, a medal, an update) has been seen too.
  const until = seenUntil(items, 0);
  useEffect(() => {
    if (open && (ready !== seen.update || until > seen.at)) markBellSeen(Math.max(seen.at, until), ready);
  }, [open, ready, until, seen.at, seen.update]);

  // Escape closes it from the bell as well as from inside, and gives the keyboard back to the bell.
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (!open || event.key !== 'Escape') return;
    event.stopPropagation();
    close(true);
  };
  // The keyboard leaving the bell and its panel (Tab past the last row) closes it, as the launcher's menus do.
  const onBlur = (event: FocusEvent<HTMLSpanElement>) => {
    const next = event.relatedTarget as Node | null;
    if (open && next !== null && !wrap.current?.contains(next)) setOpen(false);
  };

  const openNews = (item: NewsItem) => {
    setNews({ invite: item.invite, name: item.name });
    setNewsOpen(true);
    setOpen(false);
  };
  const openMedals = () => {
    setOpen(false);
    navigate({ name: 'achievements' });
  };

  return (
    <span ref={wrap} className="bell" onKeyDown={onKeyDown} onBlur={onBlur}>
      <button
        ref={key}
        type="button"
        className="tb-btn"
        aria-label={t('notifications.open')}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-describedby={fresh ? newId : undefined}
        onClick={toggle}
      >
        <Bell aria-hidden />
        {fresh && (
          <span className="tb-new" aria-hidden>
            <span id={newId} className="sr-only">
              {t('titlebar.personalizeNew')}
            </span>
          </span>
        )}
      </button>
      {open && (
        <div ref={panel} id={panelId} role="dialog" aria-label={t('notifications.title')} className="bell-panel" tabIndex={-1}>
          <p className="bell-title">{t('notifications.title')}</p>
          {items.length === 0 ? (
            <p className="bell-empty">{t('notifications.empty')}</p>
          ) : (
            <ul className="bell-list">
              {items.map((item) => (
                <li key={item.kind === 'update' ? 'update' : item.kind === 'news' ? `news:${item.invite}` : `medal:${item.medal.id}`} className="bell-item">
                  {item.kind === 'update' ? (
                    <UpdateRow version={item.version} />
                  ) : item.kind === 'news' ? (
                    <NewsRow item={item} onOpen={() => openNews(item)} />
                  ) : (
                    <MedalRow item={item} onOpen={openMedals} />
                  )}
                  {/* Closes the row for good; a newer post, tier or update is a new row and comes back. */}
                  <button
                    type="button"
                    className="bell-dismiss"
                    aria-label={t('notifications.dismiss')}
                    title={t('notifications.dismiss')}
                    onClick={() => {
                      dismissBellRow(bellKey(item));
                      panel.current?.focus();
                    }}
                  >
                    <Close aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {news &&
        createPortal(
          <NewsDialog
            key={news.invite}
            invite={news.invite}
            name={news.name}
            open={newsOpen}
            onClose={() => {
              setNewsOpen(false);
              key.current?.focus();
            }}
          />,
          document.body,
        )}
    </span>
  );
}

/** The ready update: the lime lamp, what is ready and when it installs (or why it can't restart yet), and Restart now. */
function UpdateRow({ version }: { version: string }) {
  const { t } = useTranslation();
  const busy = useUpdateBusy();
  const hintId = useId();
  return (
    <div className="bell-row bell-update">
      <span className="bell-lamp bg-lime" aria-hidden />
      <span className="bell-text">
        <span className="bell-head">{t('notifications.update', { version })}</span>
        <span id={hintId} className="bell-sub">
          {t(busy ? 'notifications.updateBusy' : 'notifications.updateHint')}
        </span>
      </span>
      <RestartNow label={t('activity.restart')} reasonId={hintId} />
    </div>
  );
}

/** A server's news: its name over the post the Home line would show, and how many more; the blue lamp while unread. */
function NewsRow({ item, onOpen }: { item: NewsItem; onOpen: () => void }) {
  const { t, i18n } = useTranslation();
  const text = item.post.type === 'modpack' ? t('news.modpack.line', { summary: modpackSummary(item.post.modpack, t) }) : item.post.title;
  const when = lineLabel(item.post, new Date(), t, i18n.language);
  const more = item.more > 0 ? t('notifications.newsMore', { count: item.more }) : null;
  const line = [text, when, more].filter(Boolean).join(' · ');
  const label = `${t('news.title', { name: item.name })}: ${line}${item.unread ? `, ${t('news.new')}` : ''}`;
  return (
    <button type="button" className="bell-row" aria-label={label} title={line} onClick={onOpen}>
      <Megaphone aria-hidden className="bell-icon" />
      <span className="bell-text">
        <span className="bell-head">{item.name}</span>
        <span className="bell-sub">{line}</span>
      </span>
      {item.unread && <span className="bell-lamp bg-blue" aria-hidden />}
    </button>
  );
}

/** A medal earned lately: its badge, its name and tier, and the day. */
function MedalRow({ item, onOpen }: { item: MedalItem; onOpen: () => void }) {
  const { t, i18n } = useTranslation();
  const { medal } = item;
  return (
    <button type="button" className="bell-row" onClick={onOpen}>
      <MedalBadge id={medal.id} tier={medal.tier} size={28} />
      <span className="bell-text">
        <span className="bell-head">{t('notifications.medal', { medal: t(`medals.${medal.id}.name`), tier: tierName(medal.tier, t) })}</span>
        <span className="bell-sub">{day(medal.earnedAt as string, i18n.language)}</span>
      </span>
    </button>
  );
}
