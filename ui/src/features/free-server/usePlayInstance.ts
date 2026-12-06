import { useEffect, useRef, useState } from 'react';
import { commands } from '../../ipc/commands';
import { isLauncherError } from '../../ipc/errors';
import { requireAccount } from '../../state/requireAccount';
import { navigate } from '../../state/route';
import { pushError } from '../../state/toasts';

/** Play an instance now, joining its server: the team ready step's Play now, once the new server is linked to the instance it
 *  was made from. The game starts with join and its Home opens; `onStarted` runs once it is on its way. Without an account
 *  that can play, the sign-in prompt opens and nothing starts. Errors are toasts, except a game already running, whose Home is
 *  where the player wants to be. */
export function usePlayInstance(onStarted?: () => void) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const run = (id: string): Promise<void> => {
    if (running.current) return Promise.resolve();
    running.current = true;
    setBusy(true);
    return (async () => {
      try {
        if (!(await requireAccount())) return;
        await commands.play(id, true);
        onStarted?.();
        navigate({ name: 'home', id });
      } catch (error) {
        if (isLauncherError(error) && error.code === 'already_running') {
          onStarted?.();
          navigate({ name: 'home', id });
        } else pushError(error);
      } finally {
        running.current = false;
        if (mounted.current) setBusy(false);
      }
    })();
  };
  return { run, busy };
}
