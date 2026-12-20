import { Meter } from './Meter';
import { useShownAfter } from './useShownAfter';

/** A step under way in a dialog (removing a mod, a pack): Play's checking meter, one blue block sweeping its channel, over
 *  one plain line saying what is happening, as Skins says it is loading, once the step has taken a moment. It is the dialog's live region. */
export function BusyLine({ label }: { label: string }) {
  // Nothing for a step's first moment: one that is done at once never flickers.
  if (!useShownAfter(true)) return null;
  return (
    <div className="busy-line" aria-busy="true">
      <Meter value={0} label={label} scan channel decorative />
      <p role="status" className="text-sm font-semibold text-ink">
        {label}
      </p>
    </div>
  );
}
