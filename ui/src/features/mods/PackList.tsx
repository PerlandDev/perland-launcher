import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { commands } from '../../ipc/commands';
import type { ContentFile, OpenTarget } from '../../ipc/schema';
import { qk, useContentFiles, useContentRemove, useInstances, useShaderSupport } from '../../state/queries';
import { navigate, type ModsTab } from '../../state/route';
import { useRun } from '../../state/runStore';
import { Button } from '../../ui/Button';
import { BusyLine } from '../../ui/BusyLine';
import { Dialog } from '../../ui/Dialog';
import { ErrorCard } from '../../ui/ErrorCard';
import { formatBytes } from '../../ui/format';
import { Folder, Gear, Package, Search, Trash } from '../../ui/Icon';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { useSingleFlight } from '../../ui/useSingleFlight';
import { ContentTabs } from './ContentTabs';
import { matcher, showsFilter } from './filterMatch';
import { ListFilter } from './ListFilter';
import { ShaderModNote } from './ShaderModNote';

export type PackKind = Exclude<ModsTab, 'mod'>;

const displayName = (file: ContentFile) => (file.folder ? file.fileName : file.fileName.replace(/\.zip$/i, ''));
const folderTarget = (kind: PackKind, id: string): OpenTarget =>
  kind === 'resource_pack' ? { kind: 'resource_packs', id } : { kind: 'shader_packs', id };

/** The Resource packs and Shaders tabs of the Mods & packs screen: what is in the instance's folder. */
export function PackList({ id, kind }: { id: string; kind: PackKind }) {
  const { t, i18n } = useTranslation();
  const listing = useInstances();
  const instance = listing.data?.instances.find((i) => i.id === id);
  const files = useContentFiles(id, kind);
  const remove = useContentRemove(id, kind);
  // The game holds its packs open, so removing waits for it to stop.
  const running = useRun(id).state !== 'idle';
  const [removing, setRemoving] = useState<ContentFile | null>(null);
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const removeOnce = useSingleFlight();
  const [query, setQuery] = useState('');
  const queryClient = useQueryClient();
  const refetch = files.refetch;

  // Players add files through Open folder and come back: show what is there now.
  useEffect(() => {
    const onFocus = () => {
      if (queryClient.isMutating() > 0) return;
      void refetch();
      // A shader mod dropped into mods/ by hand counts too.
      if (kind === 'shader') void queryClient.invalidateQueries({ queryKey: qk.shaderSupport(id) });
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [queryClient, refetch, kind, id]);

  const openFolder = () => {
    setOpening(true);
    setFailure(null);
    void commands
      .openFolder(folderTarget(kind, id))
      .catch((error: unknown) => setFailure({ error }))
      .finally(() => setOpening(false));
  };

  const closeRemove = () => setRemoving(null);
  const confirmRemove = (file: ContentFile) =>
    removeOnce((done) =>
      remove.mutate(file.fileName, {
        onSettled: () => {
          closeRemove();
          done();
        },
      }),
    );

  // Shaders run through a loader's shader mod; a vanilla instance has nothing to run them, so no
  // Find button there (the list still shows what is in the folder).
  const needsLoader = kind === 'shader' && instance !== undefined && !instance.game.loader;
  const canFind = instance !== undefined && !needsLoader;
  const shaders = useShaderSupport(id, kind === 'shader' && Boolean(instance?.game.loader));
  // Without its shader mod the game has no Shader Packs menu either, so the note takes the hint's place.
  const noShaderMod = kind === 'shader' && shaders.data?.installed === false && shaders.data.wanted !== null;
  const list = files.data ?? [];
  const filtering = showsFilter(list.length) && query.trim() !== '';
  const matches = matcher(filtering ? query : '');
  const shown = list.filter((f) => matches(displayName(f), f.fileName));
  const managed = shown.filter((f) => f.managed);
  const yours = shown.filter((f) => !f.managed);
  const loading = listing.isPending || files.isPending;

  const row = (file: ContentFile) => (
    <li key={file.fileName} className="content-row">
      <span className="content-icon" aria-hidden>
        <Package />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{displayName(file)}</p>
        {!file.folder && <p className="tabular text-sm text-ink-dim">{formatBytes(file.size, i18n.language)}</p>}
      </div>
      {file.folder && <span className="tag">{t('packs.folder')}</span>}
      {!file.managed && !file.folder && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('packs.remove', { name: displayName(file) })}
          aria-disabled={running || undefined}
          icon={<Trash />}
          onClick={() => {
            if (!running) setRemoving(file);
          }}
        />
      )}
    </li>
  );

  return (
    <ScreenFrame
      title={t('mods.screenTitle')}
      wide
      actionsBelow
      subtitle={instance && filtering ? `${instance.name} · ${t(`mods.filter.shown.${kind}`, { shown: shown.length, count: list.length })}` : instance?.name}
      onBack={() => navigate({ name: 'home', id })}
      actions={
        <>
          {canFind && (
            <Button icon={<Search />} onClick={() => navigate({ name: 'browse', kind, instance: id })}>
              {kind === 'resource_pack' ? t('packs.findResourcePacks') : t('packs.findShaders')}
            </Button>
          )}
          <Button icon={<Folder />} disabled={opening} onClick={openFolder}>
            {t('common.openFolder')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <ContentTabs id={id} active={kind}>
          {showsFilter(list.length) && <ListFilter kind={kind} total={list.length} value={query} onChange={setQuery} />}
        </ContentTabs>
        {needsLoader && (
          <div className="note-plate">
            <p className="min-w-0 flex-1">{t('packs.shadersNeedLoader')}</p>
            {/* Centred on the note's first line, like its lamp; a ghost has no face at rest to crowd the plate's edge. */}
            <Button variant="ghost" icon={<Gear />} className="-my-2 shrink-0 self-start" onClick={() => navigate({ name: 'instanceSettings', id, focus: 'loader' })}>
              {t('mods.chooseLoader')}
            </Button>
          </div>
        )}
        {running && <p className="note-plate">{t('packs.running')}</p>}
        {kind === 'shader' && instance?.game.loader && <ShaderModNote instance={instance} />}
        {/* Vanilla, or a modded instance without its shader mod, has no Shader Packs menu: the hint would point nowhere. */}
        {!needsLoader && !noShaderMod && (
          <p className="info-line">{kind === 'resource_pack' ? t('install.turnOnResourcePack') : t('install.turnOnShader')}</p>
        )}
        {failure && <ErrorCard error={failure.error} />}
        {loading && <p className="text-ink-dim">{t('common.loading')}</p>}
        {files.isError && (
          <ErrorCard
            error={files.error}
            actions={
              <Button disabled={files.isFetching} onClick={() => void files.refetch()}>
                {t('common.retry')}
              </Button>
            }
          />
        )}
        {!loading && files.isSuccess && (
          <>
            {managed.length > 0 && (
              <section className="content-section" aria-labelledby="pack-files">
                <h2 id="pack-files" className="text-lg font-bold">
                  {t('mods.fromPackTitle')}
                </h2>
                <ul>{managed.map(row)}</ul>
              </section>
            )}
            {yours.length > 0 && (
              <section className="content-section" aria-labelledby="your-packs">
                <h2 id="your-packs" className="text-lg font-bold">
                  {t('packs.yours')}
                </h2>
                <ul>{yours.map(row)}</ul>
              </section>
            )}
            {/* The empty line only when the folder holds nothing at all, not under a pack's own files,
                and not on vanilla shaders, where the loader note already says why and there is no Find. */}
            {list.length === 0 && !needsLoader && <p className="empty-slot">{t(`packs.empty.${kind}`)}</p>}
            {filtering && shown.length === 0 && <p className="empty-slot">{t('mods.filter.none', { query: query.trim() })}</p>}
          </>
        )}
      </div>
      {removing && (
        <Dialog
          open
          onClose={closeRemove}
          title={t('packs.removeTitle', { name: displayName(removing) })}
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
          {t('packs.removeBody')}
          {remove.isPending && (
            <div className="mt-4">
              <BusyLine label={t('mods.removing', { name: displayName(removing) })} />
            </div>
          )}
        </Dialog>
      )}
    </ScreenFrame>
  );
}
