import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ServerPackChange, ServerPackView, ServerStatus } from '../../ipc/schema';
import { isLauncherError } from '../../ipc/errors';
import { commands } from '../../ipc/commands';
import { useServerPack, useServerPackMutations } from '../../state/queries';
import { Button } from '../../ui/Button';
import { Meter } from '../../ui/Meter';
import { useShownAfter } from '../../ui/useShownAfter';
import { ErrorCard } from '../../ui/ErrorCard';
import { Trash, Undo } from '../../ui/Icon';
import { useSingleFlight } from '../../ui/useSingleFlight';
import { InstallDialog } from '../browse/InstallDialog';
import { useInstallFlow } from '../browse/useInstallFlow';
import { ApplyDialog } from './ApplyDialog';
import { matcher } from './filterMatch';
import { ModIcon } from './ModIcon';
import { onServerRows, packState, removable, undoable } from './serverPackRules';

/** A refusal only Perland can sort out (GitHub refused the merge, the pack needs a hand): Open in Perland beside it. */
export function PackErrorCard({ error, view }: { error: unknown; view: ServerPackView }) {
  const { t } = useTranslation();
  const held = isLauncherError(error) && error.code === 'pack_held';
  return (
    <ErrorCard
      error={error}
      actions={
        held ? (
          <Button onClick={() => void commands.manageOpenPanel(view.tenantId, view.stack).catch(() => {})}>
            {t('serverPack.openPanel')}
          </Button>
        ) : undefined
      }
    />
  );
}

/** The server's modpack couldn't be read (offline, Perland down): say so, since mods added now stay on this computer. */
export function ServerPackReadFailed({ id, server }: { id: string; server: string }) {
  const { t } = useTranslation();
  const pack = useServerPack(id, true, { fresh: true });
  if (!pack.isError) return null;
  return (
    <div className="note-plate" role="status">
      <p className="min-w-0 flex-1">{t('serverPack.plate.readFailed', { server })}</p>
      <Button className="shrink-0 self-center" disabled={pack.isFetching} onClick={() => void pack.refetch()}>
        {t('common.retry')}
      </Button>
    </div>
  );
}

/** The line under a waiting change: what it does for everyone. */
function changeLine(t: ReturnType<typeof useTranslation>['t'], change: ServerPackChange) {
  if (change.op === 'remove') return t('serverPack.removed');
  if (change.dependency && change.requiredBy.length > 0) return t('serverPack.neededBy', { names: change.requiredBy.join(', ') });
  return t('serverPack.added');
}

/** The top of the Mods tab on an instance of the player's own server: what is waiting for the server, the way to apply it,
 *  then the server's mods. The player's own jars follow, under "Only on your computer", in the tab itself. */
export function ServerPackSections({
  id,
  view,
  server,
  status,
  query = '',
}: {
  id: string;
  view: ServerPackView;
  server: string;
  status: ServerStatus | null;
  /** The Mods tab's filter: only rows whose names hold it show, and a section left with none goes. */
  query?: string;
}) {
  const { t } = useTranslation();
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const fail = (error: unknown) => setFailure({ error });
  const { remove, undo, catchUp } = useServerPackMutations(id, { inline: true });
  const [applying, setApplying] = useState(false);
  const once = useSingleFlight();
  // "Just for me" installs the mod on this computer the way Browse does, after it leaves the server's draft.
  const flow = useInstallFlow({ onError: fail });
  const state = packState(view);
  const busy = remove.isPending || undo.isPending || catchUp.isPending;
  // Which row the Engine is answering for, so that row says it is at work while the others wait.
  const [working, setWorking] = useState<string | null>(null);
  // Only once the Engine has taken a moment: an answer that comes at once changes the row with no busy state between.
  const slow = useShownAfter(busy && working !== null);
  const workingRow = (key: string, label: string) =>
    working === key && slow ? (
      <span className="row-busy" role="status">
        <span className="row-busy-meter">
          <Meter value={0} label={label} scan channel decorative />
        </span>
        <span className="text-sm font-semibold">{label}</span>
      </span>
    ) : null;
  // The Engine takes no write on a draft that follows a branch the server left: it is finished in Perland.
  const writable = state !== 'stale';
  const others = view.others[0];

  const act = (run: (done: () => void) => void) =>
    once((done) => {
      setFailure(null);
      run(done);
    });

  const keepLocal = (change: ServerPackChange) =>
    act((done) =>
      undo.mutate(change.paths, {
        onError: fail,
        onSuccess: () => {
          if (change.projectId)
            void flow.start({ project: change.projectId, version: change.versionId, target: { kind: 'instance', id } });
        },
        onSettled: done,
      }),
    );

  if (state === 'readOnly') {
    return (
      <p className="note-plate" data-lamp="none">
        {t('serverPack.plate.readOnly', { server })}
      </p>
    );
  }

  const matches = matcher(query);
  const filtering = query.trim() !== '';
  const rows = onServerRows(view).filter((mod) => matches(mod.name, mod.filename));
  const waiting = view.waiting.filter((change) => matches(change.name, change.file));
  return (
    <>
      <div className="note-plate" data-lamp={state === 'clean' ? 'none' : undefined} role="status">
        <div className="grid min-w-0 flex-1 gap-1">
          {state === 'clean' ? (
            <p>{t('serverPack.plate.clean', { server })}</p>
          ) : state === 'undeployed' ? (
            <>
              <p className="font-semibold">{t('serverPack.plate.undeployed', { server })}</p>
              <p className="text-ink-dim">{t('serverPack.plate.undeployedBody')}</p>
            </>
          ) : (
            <>
              <p className="font-semibold">{t('serverPack.plate.waiting', { count: view.waiting.length, server })}</p>
              <p className="text-ink-dim">
                {state === 'behind'
                  ? t('serverPack.plate.behind', { server })
                  : state === 'stale'
                    ? t('serverPack.plate.stale', { server })
                    : t('serverPack.plate.waitingBody')}
              </p>
            </>
          )}
          {others && <p className="text-sm text-ink-dim">{t('serverPack.plate.others', { name: others.author, count: others.itemCount })}</p>}
        </div>
        {state === 'stale' && (
          <Button className="shrink-0 self-center" onClick={() => void commands.manageOpenPanel(view.tenantId, view.stack).catch(() => {})}>
            {t('serverPack.openPanel')}
          </Button>
        )}
        {(state === 'waiting' || state === 'undeployed') && (
          <Button className="shrink-0 self-center" onClick={() => setApplying(true)}>
            {t('serverPack.apply')}
          </Button>
        )}
        {state === 'behind' && (
          <Button
            className="shrink-0 self-center"
            disabled={busy}
            onClick={() => act((done) => catchUp.mutate(undefined, { onError: fail, onSettled: done }))}
          >
            {t('serverPack.catchUp')}
          </Button>
        )}
      </div>
      {failure && <PackErrorCard error={failure.error} view={view} />}
      {waiting.length > 0 && (
        <section className="content-section" aria-labelledby="server-waiting">
          <h2 id="server-waiting" className="text-lg font-bold">
            {t('serverPack.waitingTitle')}
          </h2>
          <ul>
            {waiting.map((change) => (
              <li key={`${change.op}:${change.file}`} className="content-row">
                <ModIcon id={id} file={null} off={change.op === 'remove'} />
                <div className="min-w-0 flex-1">
                  <p className={`truncate font-semibold ${change.op === 'remove' ? 'text-ink-dim line-through' : ''}`}>{change.name}</p>
                  <p className="text-sm text-ink-dim">
                    {changeLine(t, change)}
                    {change.versionNumber && ` · ${t('serverPack.version', { version: change.versionNumber })}`}
                  </p>
                </div>
                {writable && removable(change) && change.projectId && (
                  <Button
                    variant="ghost"
                    aria-label={t('serverPack.keepLocalLabel', { name: change.name })}
                    disabled={busy || flow.busy}
                    onClick={() => keepLocal(change)}
                  >
                    {t('serverPack.keepLocal')}
                  </Button>
                )}
                {writable && undoable(change) && (workingRow(change.paths.join('|'), t('serverPack.undoing')) ?? (
                  <Button
                    variant="ghost"
                    icon={<Undo />}
                    aria-label={t('serverPack.undoLabel', { name: change.name })}
                    disabled={busy}
                    onClick={() =>
                      act((done) => {
                        setWorking(change.paths.join('|'));
                        undo.mutate(change.paths, { onError: fail, onSettled: done });
                      })
                    }
                  >
                    {t('serverPack.undo')}
                  </Button>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!(filtering && rows.length === 0) && (
      <section className="content-section" aria-labelledby="server-mods">
        <h2 id="server-mods" className="text-lg font-bold">
          {t('serverPack.onServerTitle')}
        </h2>
        {rows.length === 0 ? (
          <p className="empty-slot">{t('serverPack.serverEmpty')}</p>
        ) : (
          <ul>
            {rows.map((mod) => (
              <li key={mod.file} className="content-row">
                <ModIcon id={id} file={mod.filename} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{mod.name}</p>
                  <p className="text-sm text-ink-dim">
                    {[
                      mod.versionNumber && t('serverPack.version', { version: mod.versionNumber }),
                      mod.side === 'client' ? t('serverPack.clientOnly') : mod.side === 'server' ? t('serverPack.serverOnly') : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {writable && mod.removable ? (workingRow(mod.file, t('serverPack.removing')) ?? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('serverPack.remove', { name: mod.name })}
                    disabled={busy}
                    icon={<Trash />}
                    onClick={() =>
                      act((done) => {
                        setWorking(mod.file);
                        remove.mutate(mod.file, { onError: fail, onSettled: done });
                      })
                    }
                  />
                )) : (
                  <span className="w-9 flex-none" aria-hidden />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      )}
      {applying && <ApplyDialog id={id} view={view} server={server} status={status} onClose={() => setApplying(false)} />}
      {flow.confirming && (
        <InstallDialog view={flow.confirming} busy={flow.busy} onConfirm={() => void flow.install(flow.confirming!)} onClose={flow.cancel} />
      )}
    </>
  );
}
