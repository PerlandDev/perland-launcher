import { commands } from '../../ipc/commands';
import { pushError } from '../../state/toasts';
import { useUpdateBusy } from '../../state/updateBusy';
import { useSingleFlight } from '../../ui/useSingleFlight';

/** Restart now: a flat 600-weight key, never lit. Off while a game or an install runs; then `reasonId` names the visible
 *  line that says why (a disabled button can't take focus, so a hover title would reach no one). One restart per press. */
export function RestartNow({ label, reasonId }: { label: string; reasonId: string }) {
  const busy = useUpdateBusy();
  const restartOnce = useSingleFlight();
  return (
    <button
      type="button"
      className="update-restart"
      disabled={busy}
      aria-describedby={busy ? reasonId : undefined}
      onClick={() => restartOnce((done) => void commands.updateRestart().catch(pushError).finally(done))}
    >
      {label}
    </button>
  );
}
