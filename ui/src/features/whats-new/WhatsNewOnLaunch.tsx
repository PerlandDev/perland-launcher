import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { commands } from '../../ipc/commands';
import type { DataSharing, NoteGroup, ReleaseNotes } from '../../ipc/schema';
import { qk, useAppInfo, useWhatsNewSeen } from '../../state/queries';
import { routeSnapshot } from '../../state/route';
import { runStore } from '../../state/runStore';
import { DataSharingDialog } from '../data-sharing/DataSharingDialog';
import { releaseNotesData } from './notes';
import { WhatsNewDialog } from './WhatsNewDialog';
import { whatsNew } from './whatsNewRules';

/** How long after the first screen loads the dialog waits, so it doesn't race whatever the launch opens (a join link). */
export const SETTLE_MS = 1500;

/** `?whatsNew` in the mocked browser build opens the dialog with every version, to look at it. */
const preview = () => import.meta.env.MODE === 'mock' && new URLSearchParams(window.location.search).has('whatsNew');

/** Once per launch: ask a player who was here before the anonymous-data question existed (once, until they answer),
 *  then show the release notes this player has not seen (design: What's new). The marker moves when
 *  the dialog opens, or at once when there is nothing to show. If the player is no longer on Home, another dialog is
 *  open or a game is starting when its turn comes, nothing opens and the marker stays, so the next launch tries again. */
export function WhatsNewOnLaunch({
  firstRunDone,
  anonymousData,
  notes = releaseNotesData,
  settleMs = SETTLE_MS,
}: {
  /** From the settings App already holds: reading them again here would refetch behind App's own error screen. The question's own reader is safe: App holds them fresh by then. */
  firstRunDone: boolean;
  anonymousData: DataSharing;
  notes?: ReleaseNotes;
  settleMs?: number;
}) {
  const qc = useQueryClient();
  const appInfo = useAppInfo().data;
  const seen = useWhatsNewSeen();
  const [groups, setGroups] = useState<NoteGroup[] | null>(() => (preview() ? notes.groups : null));
  // The groups held back while the question is open: they open the moment it is answered.
  const [asking, setAsking] = useState<NoteGroup[] | null>(null);
  const checked = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const mark = useCallback(
    () =>
      void commands
        .whatsNewMark()
        .then(() => qc.setQueryData(qk.whatsNewSeen, appInfo?.version))
        .catch(() => {}),
    [qc, appInfo?.version],
  );

  const loaded = appInfo !== undefined && seen.isSuccess;
  useEffect(() => {
    if (!loaded || checked.current) return;
    checked.current = true;
    if (preview()) return;
    const result = whatsNew({ notes, running: appInfo.version, seen: seen.data, firstRunDone, dev: appInfo.build === 'dev' });
    if (result.mark === 'now') mark();
    const ask = firstRunDone && anonymousData === 'ask';
    const show = (shown: NoteGroup[], moveMarker: boolean) => {
      if (shown.length === 0 && !ask) return;
      // Not cleared on cleanup: the check runs once, and a strict-mode remount must not cancel it.
      setTimeout(() => {
        // Its turn only on the screen every launch starts on: a perland:// link has by now opened Join server or New
        // instance, which are screens, not dialogs.
        if (!alive.current || routeSnapshot().name !== 'home' || document.querySelector('dialog[open]') || runStore.active().length > 0) return;
        if (ask) {
          setAsking(shown);
          return;
        }
        setGroups(shown);
        if (moveMarker) mark();
      }, settleMs);
    };
    show(result.groups, result.groups.length > 0);
  }, [loaded, notes, appInfo, firstRunDone, anonymousData, seen.data, settleMs, mark]);

  const answered = () => {
    const held = asking ?? [];
    setAsking(null);
    if (held.length === 0) return;
    setGroups(held);
    mark();
  };

  return (
    <>
      <DataSharingDialog open={asking !== null} onAnswered={answered} />
      <WhatsNewDialog open={groups !== null} groups={groups ?? []} all={notes.groups} onClose={() => setGroups(null)} />
    </>
  );
}
