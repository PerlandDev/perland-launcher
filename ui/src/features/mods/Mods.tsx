import { useQueryClient } from '@tanstack/react-query';
import { open } from '@tauri-apps/plugin-dialog';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { commands } from '../../ipc/commands';
import type { DropSkipped, LocalMod } from '../../ipc/schema';
import { useInstances, useModMutations, useMods, usePackContents, usePackOptional, useServerPack } from '../../state/queries';
import { navigate, type ModsTab } from '../../state/route';
import { useRun } from '../../state/runStore';
import { skipList } from '../drop/dropPlan';
import { isPack, isServer } from '../home/labels';
import { Button } from '../../ui/Button';
import { BusyLine } from '../../ui/BusyLine';
import { Dialog } from '../../ui/Dialog';
import { ErrorCard } from '../../ui/ErrorCard';
import { formatBytes } from '../../ui/format';
import { Folder, Gear, Plus, Search, Trash } from '../../ui/Icon';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { Toggle } from '../../ui/Toggle';
import { useSingleFlight } from '../../ui/useSingleFlight';
import { ContentTabs } from './ContentTabs';
import { matcher, showsFilter } from './filterMatch';
import { ListFilter } from './ListFilter';
import { ModIcon } from './ModIcon';
import { PackList } from './PackList';
import { ServerPackReadFailed, ServerPackSections } from './ServerPack';

const displayName = (fileName: string) => fileName.replace(/\.disabled$/, '').replace(/\.jar$/i, '');
const isJar = (path: string) => /\.jar$/i.test(path);
const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;
/** A pack mod's jar in `mods/`, or `null` when its path is anywhere else. */
const packJar = (path: string) => /^mods\/[^/\\]+$/.test(path) ? path.slice('mods/'.length) : null;

/** `names` are chosen files that aren't jars; `refused` are jars the core skipped (already there, from the pack). */
type Notice = { kind: 'busy' } | { kind: 'skipped'; names: string[]; refused: DropSkipped[] };

/** Mods & packs: a tab each for mods, resource packs and shaders. No tab means Mods. */
export function Mods({ id, tab }: { id: string; tab?: ModsTab }) {
  // Keyed by tab, so each tab starts with an empty filter.
  return tab === 'resource_pack' || tab === 'shader' ? <PackList key={tab} id={id} kind={tab} /> : <ModList id={id} />;
}

function ModList({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const listing = useInstances();
  const instance = listing.data?.instances.find((i) => i.id === id);
  const mods = useMods(id);
  const pack = instance ? isPack(instance) : false;
  const contents = usePackContents(id, pack);
  const optional = usePackOptional(id, { inline: true });
  // An instance of a server the player runs edits that server's modpack here; any other server instance answers null.
  const serverPack = useServerPack(id, instance ? isServer(instance) : false, { fresh: true });
  const ownPack = serverPack.data?.editable ? serverPack.data : null;
  // A pack instance lists its own mods apart; the jars below are only the player's. Until the
  // listing says which kind this is, nothing is listed: a pack's jars must never show as removable.
  const source = pack ? contents : mods;
  const loading = listing.isPending || source.isPending;
  // The game holds its jars open, so toggling or removing waits for it to stop. Adding is fine.
  const running = useRun(id).state !== 'idle';
  const queryClient = useQueryClient();
  const refetchMods = source.refetch;
  const { toggle, add, remove } = useModMutations(id, { inline: true });
  const [removing, setRemoving] = useState<LocalMod | null>(null);
  const [picking, setPicking] = useState(false);
  const [opening, setOpening] = useState(false);
  // Failures from the file dialog, opening the folder, toggling and adding. (Drops on the window go through
  // DropZone, which reports in a toast.)
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const fail = useCallback((error: unknown) => setFailure({ error }), []);
  // What happened to the files the player just gave us, when it is not an error.
  const [notice, setNotice] = useState<Notice | null>(null);
  const addOnce = useSingleFlight();
  const toggleOnce = useSingleFlight();
  const removeOnce = useSingleFlight();
  const addMods = add.mutate;
  const [query, setQuery] = useState('');

  const submit = useCallback(
    (paths: string[]) => {
      if (paths.length === 0) return;
      const jars = paths.filter(isJar);
      const skipped: Notice | null = jars.length < paths.length ? { kind: 'skipped', names: paths.filter((p) => !isJar(p)).map(baseName), refused: [] } : null;
      if (jars.length === 0) {
        setNotice(skipped);
        return;
      }
      const started = addOnce((done) => {
        setFailure(null);
        setNotice(skipped);
        addMods(jars, {
          onSuccess: ({ skipped: refused }) => {
            if (refused.length > 0) setNotice({ kind: 'skipped', names: skipped?.kind === 'skipped' ? skipped.names : [], refused });
          },
          onError: fail,
          onSettled: () => {
            setNotice((current) => (current?.kind === 'busy' ? null : current));
            done();
          },
        });
      });
      if (!started) setNotice({ kind: 'busy' });
    },
    [addOnce, addMods, fail],
  );

  // Players add files through Open folder and come back: show what is there now.
  useEffect(() => {
    const onFocus = () => {
      if (queryClient.isMutating() === 0) void refetchMods();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [queryClient, refetchMods]);

  const pick = async () => {
    setPicking(true);
    setFailure(null);
    setNotice(null);
    try {
      const chosen = await open({ multiple: true, title: t('mods.pickTitle'), filters: [{ name: t('mods.jarFiles'), extensions: ['jar'] }] });
      if (Array.isArray(chosen)) submit(chosen);
    } catch (error: unknown) {
      fail(error);
    } finally {
      setPicking(false);
    }
  };

  const openFolder = () => {
    setOpening(true);
    setFailure(null);
    void commands
      .openFolder({ kind: 'mods', id })
      .catch(fail)
      .finally(() => setOpening(false));
  };

  const closeRemove = () => {
    remove.reset();
    setRemoving(null);
  };
  const confirmRemove = (mod: LocalMod) =>
    removeOnce((done) => remove.mutate(mod.fileName, { onSuccess: closeRemove, onSettled: done }));

  // Mods need a loader: a vanilla instance shows how to get one instead of an empty list to fill.
  const vanilla = instance !== undefined && !pack && !instance.game.loader;
  const own = (listing.isPending ? undefined : pack ? contents.data?.additions : mods.data) ?? [];
  const managed = contents.data?.managed ?? [];
  // Every row this tab can show: the player's jars, and the server's mods or else the pack's.
  const total = own.length + (ownPack ? ownPack.onServer.length : managed.length);
  const filtering = showsFilter(total) && query.trim() !== '';
  const matches = matcher(filtering ? query : '');
  const list = own.filter((mod) => matches(displayName(mod.fileName)));
  const packShown = managed.filter((mod) => matches(mod.name, mod.path));
  const serverShown = ownPack ? ownPack.onServer.filter((mod) => matches(mod.name, mod.filename)) : [];
  const shown = list.length + (ownPack ? serverShown.length : packShown.length);
  const nothingMatches = filtering && shown === 0 && !ownPack?.waiting.some((change) => matches(change.name, change.file));
  // A name normally keys its row, so a toggle (which renames the file) keeps focus. A .jar and its
  // .jar.disabled twin share a name, so those fall back to the file name.
  const nameCount = new Map<string, number>();
  for (const mod of own) nameCount.set(displayName(mod.fileName), (nameCount.get(displayName(mod.fileName)) ?? 0) + 1);
  return (
    <ScreenFrame
      title={t('mods.screenTitle')}
      wide
      actionsBelow
      subtitle={
        instance
          ? `${instance.name} · ${filtering ? t('mods.filter.shown.mod', { shown, count: total }) : t('mods.count', { count: total })}`
          : undefined
      }
      onBack={() => navigate({ name: 'home', id })}
      actions={
        <>
          {instance?.game.loader && (
            <Button icon={<Search />} onClick={() => navigate({ name: 'browse', kind: 'mod', instance: id })}>
              {t('browse.findMods')}
            </Button>
          )}
          <Button icon={<Folder />} disabled={opening} onClick={openFolder}>
            {t('common.openFolder')}
          </Button>
          {/* A vanilla instance can't load mods: the core skips them, as a drop does, so there is nothing to add. */}
          {instance?.game.loader && (
            <Button variant="primary" icon={<Plus />} disabled={picking || add.isPending} onClick={() => void pick()}>
              {t('mods.add')}
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-4">
        <ContentTabs id={id} active="mod">
          {showsFilter(total) && <ListFilter kind="mod" total={total} value={query} onChange={setQuery} />}
        </ContentTabs>
        {vanilla && (
          <div className="note-plate">
            <p className="min-w-0 flex-1">{t('mods.vanillaNote')}</p>
            {/* Two ways forward for a vanilla instance: give it a loader, or start from a modpack, which brings its own. */}
            <div className="flex shrink-0 flex-wrap gap-2 self-center">
              <Button variant="ghost" icon={<Gear />} onClick={() => navigate({ name: 'instanceSettings', id, focus: 'loader' })}>
                {t('mods.chooseLoader')}
              </Button>
              <Button variant="ghost" icon={<Search />} onClick={() => navigate({ name: 'browse', kind: 'modpack' })}>
                {t('browse.browseModpacks')}
              </Button>
            </div>
          </div>
        )}
        {running && <p className="note-plate">{t('mods.running')}</p>}
        {failure && <ErrorCard error={failure.error} />}
        {notice && (
          <p role="status" className="note-plate">
            {notice.kind === 'busy'
              ? t('mods.busy')
              : [notice.names.length > 0 && t('mods.skipped', { names: notice.names.join(', ') }), notice.refused.length > 0 && skipList(t, notice.refused)]
                  .filter(Boolean)
                  .join(' ')}
          </p>
        )}
        {loading && <p className="text-ink-dim">{t('common.loading')}</p>}
        {source.isError && (
          <ErrorCard
            error={source.error}
            actions={
              <Button disabled={source.isFetching} onClick={() => void source.refetch()}>
                {t('common.retry')}
              </Button>
            }
          />
        )}
        {nothingMatches && <p className="empty-slot">{t('mods.filter.none', { query: query.trim() })}</p>}
        {instance?.server && <ServerPackReadFailed id={id} server={instance.server.name} />}
        {serverPack.data && instance?.server && (
          <ServerPackSections id={id} view={serverPack.data} server={instance.server.name} status={instance.server.lastStatus} query={filtering ? query : ''} />
        )}
        {pack && contents.isSuccess && !ownPack && !(filtering && packShown.length === 0) && (
          <section className="content-section" aria-labelledby="pack-mods">
            <h2 id="pack-mods" className="text-lg font-bold">{t('mods.fromPackTitle')}</h2>
            {packShown.length === 0 ? (
              <p className="empty-slot">{t('mods.packEmpty')}</p>
            ) : (
              <ul>
                {packShown.map((mod) => (
                  <li key={mod.path} className="content-row">
                    <ModIcon id={id} file={packJar(mod.path)} off={mod.optional ? !mod.optional.enabled : false} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{mod.name}</p>
                      {mod.optional?.description && <p className="text-sm text-ink-dim">{mod.optional.description}</p>}
                    </div>
                    {mod.optional ? (
                      <>
                        <Toggle
                          checked={mod.optional.enabled}
                          disabled={optional.isPending}
                          label={t('mods.toggle', { name: mod.name })}
                          onChange={(on) => optional.mutate({ path: mod.path, enabled: on }, { onError: fail })}
                        />
                        {/* Holds the Remove button's place, so this toggle lines up with the additions' toggles. */}
                        <span className="w-9 flex-none" aria-hidden />
                      </>
                    ) : (
                      <span className="tag">{t('mods.fromPack')}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {packShown.some((m) => m.optional) && <p className="text-sm text-ink-dim">{t('mods.optionalNote')}</p>}
          </section>
        )}
        {/* The player's own jars: their own section on a pack, so the pack's heading doesn't claim them. A filter that
            leaves none of them hides the section, heading and all. */}
        {!(filtering && list.length === 0) && (
        <section className="content-section" aria-labelledby={(pack && contents.isSuccess) || ownPack ? 'pack-additions' : undefined}>
          {((pack && contents.isSuccess) || ownPack) && (
            <h2 id="pack-additions" className="text-lg font-bold">
              {ownPack ? t('serverPack.localTitle') : t('mods.additionsTitle')}
            </h2>
          )}
          {!loading && source.isSuccess && list.length === 0 && !vanilla && <p className="empty-slot">{ownPack ? t('serverPack.localEmpty') : pack ? t('mods.noAdditions') : t('mods.empty')}</p>}
          <ul>
            {list.map((mod) => {
              const name = displayName(mod.fileName);
              return (
                <li key={(nameCount.get(name) ?? 0) > 1 ? mod.fileName : name} className="content-row">
                  <ModIcon id={id} file={mod.fileName} version={mod.size} off={!mod.enabled} />
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-semibold ${mod.enabled ? '' : 'text-ink-dim'}`}>{name}</p>
                    <p className="tabular text-sm text-ink-dim">{formatBytes(mod.size, i18n.language)}</p>
                  </div>
                  <Toggle
                    checked={mod.enabled}
                    disabled={toggle.isPending || running}
                    label={t('mods.toggle', { name })}
                    onChange={(on) =>
                      toggleOnce((done) => {
                        setFailure(null);
                        toggle.mutate({ file: mod.fileName, enabled: on }, { onError: fail, onSettled: done });
                      })
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('mods.remove', { name })}
                    aria-disabled={running || undefined}
                    icon={<Trash />}
                    onClick={() => {
                      if (!running) setRemoving(mod);
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </section>
        )}
      </div>
      {removing && (
        <Dialog
          open
          onClose={closeRemove}
          title={t('mods.removeTitle', { name: displayName(removing.fileName) })}
          actions={
            <>
              <Button onClick={closeRemove} disabled={remove.isPending}>
                {t('common.cancel')}
              </Button>
              <Button variant="danger" disabled={remove.isPending} onClick={() => confirmRemove(removing)}>
                {remove.isPending ? t('mods.removingKey') : t('mods.removeConfirm')}
              </Button>
            </>
          }
        >
          {t('mods.removeBody')}
          {/* Removing can take a moment on a slow disk: the dialog says it is at work, as Skins does while it loads. */}
          {remove.isPending && (
            <div className="mt-4">
              <BusyLine label={t('mods.removing', { name: displayName(removing.fileName) })} />
            </div>
          )}
          {remove.isError && (
            <div className="mt-4">
              <ErrorCard error={remove.error} />
            </div>
          )}
        </Dialog>
      )}
    </ScreenFrame>
  );
}
