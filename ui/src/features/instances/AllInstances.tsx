import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InstanceThumb } from '../../art/InstanceThumb';
import { Marquee } from '../../art/Marquee';
import { artSeed } from '../../art/seed';
import { commands } from '../../ipc/commands';
import type { Instance } from '../../ipc/schema';
import { useInstanceArt, useInstances, usePlaytime, useSaveSettings, useSettings } from '../../state/queries';
import { navigate } from '../../state/route';
import { useRun } from '../../state/runStore';
import { pushError } from '../../state/toasts';
import { Button } from '../../ui/Button';
import { Bookmark, Bulletlist, Grid, Plus, Search } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { formatPlaytime } from '../../ui/playtime';
import { useSingleFlight } from '../../ui/useSingleFlight';
import { versionLine } from '../home/labels';
import { useInstanceActions } from '../home/InstanceMenu';
import { statusWord } from '../servers/statusWord';
import { pinnedOf, setPinned } from './railPlan';
import {
  arrange,
  countKinds,
  KIND_FILTERS,
  lastPlayedWhen,
  savedView,
  saveView,
  SORTS,
  type InstanceSort,
  type InstanceView,
  type KindFilter,
  type Played,
} from './view';

/** Everything an instance's row or tile needs from the screen. */
interface Shared {
  played: Map<string, Played>;
  now: number;
  pinned: Set<string>;
  onPin: (id: string, pin: boolean) => void;
}

/** Every instance, searchable, sorted and filtered, with the ones the rail keeps pinned on top. The rail's All instances key
 *  opens it once the rail holds too many to show them all. Play lights per tile, only under the pointer or keyboard, so the
 *  screen never has two lit buttons; pinning is a quiet key that sinks into its slot with the lime lamp. */
export function AllInstances() {
  const { t, i18n } = useTranslation();
  const { data } = useInstances();
  const settings = useSettings();
  const save = useSaveSettings();
  const playtime = usePlaytime();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [sort, setSort] = useState<InstanceSort>('recent');
  const [view, setView] = useState<InstanceView>(savedView);
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const sortId = useId();

  const instances = useMemo(() => data?.instances ?? [], [data]);
  const order = useMemo(() => instances.map((i) => i.id), [instances]);
  const chosen = settings.data?.pinnedInstances ?? null;
  const pinnedIds = useMemo(() => pinnedOf(order, chosen), [order, chosen]);
  const played = useMemo(
    () => new Map((playtime.data ?? []).map((p) => [p.id, { seconds: p.seconds, lastPlayed: p.lastPlayed }])),
    [playtime.data],
  );
  const counts = useMemo(() => countKinds(instances), [instances]);
  const shown = useMemo(
    () => arrange(instances, { query, kind, sort, played, locale: i18n.language }),
    [instances, query, kind, sort, played, i18n.language],
  );
  const shownIds = new Set(shown.map((i) => i.id));
  // The pinned keep the rail's order whatever the sort: they are the rail.
  const pinned = pinnedIds.map((id) => instances.find((i) => i.id === id)).filter((i): i is Instance => !!i && shownIds.has(i.id));
  const rest = shown.filter((i) => !pinnedIds.includes(i.id));
  const filtered = query.trim() !== '' || kind !== 'all';

  const onPin = (id: string, pin: boolean) => {
    if (settings.data) save.mutate({ ...settings.data, pinnedInstances: setPinned(order, chosen, [id], pin) });
  };
  const shared: Shared = { played, now, pinned: new Set(pinnedIds), onPin };
  const pickView = (next: InstanceView) => {
    setView(next);
    saveView(next);
  };

  return (
    <ScreenFrame
      title={t('instances.title')}
      subtitle={t('instances.subtitle', { count: instances.length, pinned: pinnedIds.length })}
      wide
      onBack={() => navigate({ name: 'home', id: null })}
      actions={
        <Button icon={<Plus />} onClick={() => navigate({ name: 'newInstance' })}>
          {t('rail.newInstance')}
        </Button>
      }
    >
      <div className="inst-controls">
        <label className="inst-search">
          <Search aria-hidden />
          <input
            type="search"
            value={query}
            aria-label={t('instances.search')}
            placeholder={t('instances.search')}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.preventDefault();
                setQuery('');
              }
            }}
          />
        </label>
        <div className="filter-key">
          <label htmlFor={sortId}>{t('instances.sort')}</label>
          <select id={sortId} value={sort} onChange={(event) => setSort(event.target.value as InstanceSort)}>
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`instances.sorts.${s}`)}
              </option>
            ))}
          </select>
        </div>
        <div role="group" aria-label={t('instances.view')} className="inst-views">
          {(['grid', 'list'] as const).map((v) => (
            <button key={v} type="button" className="chip" aria-pressed={view === v} onClick={() => pickView(v)}>
              {v === 'grid' ? <Grid aria-hidden /> : <Bulletlist aria-hidden />}
              {t(`instances.views.${v}`)}
            </button>
          ))}
        </div>
      </div>
      <div role="group" aria-label={t('instances.kind')} className="inst-kinds">
        {KIND_FILTERS.map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
            {t(`instances.kinds.${k}`)}
            <span className="inst-count tabular">{counts[k]}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="inst-none" role="status">
          {instances.length === 0 ? t('home.emptyBody') : t('instances.none')}
        </p>
      ) : (
        <>
          {pinned.length > 0 && (
            <section className="inst-section" aria-labelledby="inst-pinned">
              <h2 id="inst-pinned">{t('instances.pinnedTitle')}</h2>
              <p className="inst-hint">{t('instances.pinnedHint')}</p>
              <Collection view={view} instances={pinned} shared={shared} />
            </section>
          )}
          {rest.length > 0 && (
            <section className="inst-section" aria-labelledby="inst-rest">
              <h2 id="inst-rest">{pinned.length > 0 || pinnedIds.length > 0 ? t('instances.restTitle') : t('instances.allTitle')}</h2>
              {!filtered && pinnedIds.length === 0 && <p className="inst-hint">{t('instances.noPinsHint')}</p>}
              <Collection view={view} instances={rest} shared={shared} />
            </section>
          )}
        </>
      )}
    </ScreenFrame>
  );
}

function Collection({ view, instances, shared }: { view: InstanceView; instances: Instance[]; shared: Shared }) {
  const { t } = useTranslation();
  if (view === 'grid') {
    return (
      <ul className="inst-grid">
        {instances.map((instance) => (
          <li key={instance.id} className="grid">
            <InstanceTile instance={instance} shared={shared} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="inst-table" role="table" aria-label={t('instances.title')}>
      <div className="inst-row inst-head" role="row">
        <span role="columnheader">{t('instances.columns.name')}</span>
        <span role="columnheader">{t('instances.columns.game')}</span>
        <span role="columnheader">{t('instances.columns.last')}</span>
        <span role="columnheader">{t('instances.columns.played')}</span>
        <span role="columnheader">
          <span className="sr-only">{t('instances.columns.actions')}</span>
        </span>
      </div>
      {instances.map((instance) => (
        <InstanceRow key={instance.id} instance={instance} shared={shared} />
      ))}
    </div>
  );
}

/** What a tile and a row share: the run, the words about time, Play and the instance's own menu. */
function useEntry(instance: Instance, shared: Shared) {
  const { t, i18n } = useTranslation();
  const run = useRun(instance.id);
  const play = useSingleFlight();
  const actions = useInstanceActions(instance);
  const stats = shared.played.get(instance.id);
  const busy = run.state !== 'idle';
  const status = busy
    ? run.state === 'running' || run.state === 'stopping'
      ? t('rail.playing')
      : t('rail.preparing')
    : instance.source.kind === 'perland'
      ? statusWord(t, instance.server?.lastStatus ?? null, null, instance.server?.gone ?? false)
      : null;
  const when = lastPlayedWhen(stats?.lastPlayed ?? 0, shared.now, i18n.language);
  const time = formatPlaytime(stats?.seconds ?? 0, t);
  const open = () => navigate({ name: 'home', id: instance.id });
  const start = () => {
    // A game on its way: Play takes the player to its Home, where its progress is.
    if (busy) return open();
    play((done) => {
      open();
      void commands.play(instance.id).catch(pushError).finally(done);
    });
  };
  const isPinned = shared.pinned.has(instance.id);
  return { run, busy, status, when, time, open, start, actions, isPinned };
}

function PinKey({ instance, shared, pinned }: { instance: Instance; shared: Shared; pinned: boolean }) {
  const { t } = useTranslation();
  const label = pinned ? t('instances.unpin', { name: instance.name }) : t('instances.pin', { name: instance.name });
  return (
    <Button
      variant="ghost"
      size="icon"
      className="inst-pin"
      aria-pressed={pinned}
      aria-label={label}
      title={label}
      icon={<Bookmark />}
      onClick={() => shared.onPin(instance.id, !pinned)}
    />
  );
}

function InstanceTile({ instance, shared }: { instance: Instance; shared: Shared }) {
  const { t } = useTranslation();
  const art = useInstanceArt(instance.id);
  const entry = useEntry(instance, shared);
  const nameId = useId();
  // Each fact stays whole: a line breaks between them, never inside "2 days 22 h".
  const facts = [entry.when ? t('instances.lastPlayed', { when: entry.when }) : t('instances.neverPlayed'), entry.time && t('home.played', { time: entry.time })].filter(
    (fact): fact is string => Boolean(fact),
  );
  return (
    <article className="inst-tile" aria-labelledby={nameId} data-instance={instance.id}>
      <div className="inst-tile-art">
        <Marquee
          seed={artSeed(instance)}
          attract={false}
          banner={art.data?.banner ?? null}
          focus={instance.bannerFocus}
          zoom={instance.bannerZoom}
          edges={instance.bannerEdges}
          aspect={instance.bannerAspect}
          className="absolute inset-0"
        />
        {entry.status && (
          <span className="inst-plate" data-live={entry.busy ? '' : undefined}>
            {entry.status}
          </span>
        )}
        <span className="inst-tile-icon">
          <InstanceThumb instance={instance} size={44} />
        </span>
      </div>
      <div className="inst-tile-body">
        <h3 id={nameId} className="inst-tile-name">
          <button type="button" onClick={entry.open} title={instance.name}>
            {instance.name}
          </button>
        </h3>
        <p className="text-sm text-ink-dim">{versionLine(t, instance)}</p>
        <p className="tabular text-sm text-ink-dim">
          {facts.map((fact, i) => (
            <span key={fact} className="whitespace-nowrap">
              {i > 0 && ' · '}
              {fact}
            </span>
          ))}
        </p>
        <div className="inst-tile-actions">
          <Button className="inst-play" aria-describedby={nameId} onClick={entry.start}>
            {entry.busy ? t('instances.open') : t('play.play')}
          </Button>
          <PinKey instance={instance} shared={shared} pinned={entry.isPinned} />
          <Menu label={t('rail.more', { name: instance.name })} items={entry.actions.items} compact floating />
        </div>
      </div>
      {entry.actions.dialogs}
    </article>
  );
}

/** "Today" at the head of its own cell; the relative phrase is lower case in a sentence. */
const capitalize = (text: string, locale: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

function InstanceRow({ instance, shared }: { instance: Instance; shared: Shared }) {
  const { t, i18n } = useTranslation();
  const entry = useEntry(instance, shared);
  return (
    <div className="inst-row" role="row" data-instance={instance.id}>
      <span role="cell" className="inst-row-name">
        <InstanceThumb instance={instance} size={32} />
        <span className="grid min-w-0">
          <button type="button" className="inst-row-open" onClick={entry.open} title={instance.name}>
            {instance.name}
          </button>
          {entry.status && (
            <span className="inst-row-status" data-live={entry.busy ? '' : undefined}>
              {entry.status}
            </span>
          )}
        </span>
      </span>
      <span role="cell" className="truncate text-ink-dim">
        {versionLine(t, instance)}
      </span>
      <span role="cell" className="text-ink-dim">
        {entry.when ? capitalize(entry.when, i18n.language) : t('instances.never')}
      </span>
      <span role="cell" className="tabular text-ink-dim">
        {entry.time || '—'}
      </span>
      <span role="cell" className="inst-row-actions">
        <Button className="inst-play" onClick={entry.start} aria-label={`${entry.busy ? t('instances.open') : t('play.play')}: ${instance.name}`}>
          {entry.busy ? t('instances.open') : t('play.play')}
        </Button>
        <PinKey instance={instance} shared={shared} pinned={entry.isPinned} />
        <Menu label={t('rail.more', { name: instance.name })} items={entry.actions.items} compact floating />
        {entry.actions.dialogs}
      </span>
    </div>
  );
}
