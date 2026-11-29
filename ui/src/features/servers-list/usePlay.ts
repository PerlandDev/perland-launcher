import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { commands } from '../../ipc/commands';
import { isLauncherError } from '../../ipc/errors';
import type { PublicServerCard as Card } from '../../ipc/schema';
import { qk, recordYourServer } from '../../state/queries';
import { requireAccount } from '../../state/requireAccount';
import { navigate } from '../../state/route';
import { askJoinTrust } from '../../state/trustPrompt';
import { pushError } from '../../state/toasts';

/** Play: add the server (or find the instance that already joins it), start the game with join, open its Home. With `follow`,
 *  a successful add also follows the server, quietly. With `onPlay`, Play runs that instead (it handles its own errors). */
export function usePlay(card: Card, follow: boolean, onPlay?: () => Promise<void>) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const run = () => {
    if (running.current) return;
    if (onPlay) {
      running.current = true;
      setBusy(true);
      void onPlay().finally(() => {
        running.current = false;
        if (mounted.current) setBusy(false);
      });
      return;
    }
    if (!card.invite) return;
    const invite = card.invite;
    running.current = true;
    setBusy(true);
    void (async () => {
      let id: string | null = null;
      try {
        // Without an account that can play, the sign-in prompt opens and nothing is added or followed.
        if (!(await requireAccount())) return;
        // Always asked, even when the card names an instance: it answers the one that joins the server
        // now, so an instance deleted since the list loaded is never played.
        // A server that installs a modpack asks first, before anything is added: Not now leaves nothing behind.
        const prompt = await commands.joinTrust(invite);
        const autoUpdate = prompt ? await askJoinTrust(prompt) : undefined;
        if (autoUpdate === null) return;
        id = (await commands.joinAdd(invite, autoUpdate)).id;
        if (follow) recordYourServer(qc, () => commands.yourServersFollow(invite));
        if (id !== card.instance) await qc.invalidateQueries({ queryKey: qk.instances });
        await commands.play(id, true);
        navigate({ name: 'home', id });
      } catch (error) {
        // This server's instance is already running: its Home is where the player wants to be.
        if (id && isLauncherError(error) && error.code === 'already_running') navigate({ name: 'home', id });
        else pushError(error);
      } finally {
        running.current = false;
        if (mounted.current) setBusy(false);
      }
    })();
  };
  return { busy, run };
}
