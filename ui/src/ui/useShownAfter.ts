import { useEffect, useState } from 'react';
import { SHOW_AFTER_MS } from './ScreenLoading';

/** Whether a step under way has taken long enough to say so: false for its first moment (`SHOW_AFTER_MS`, as a screen's
 *  loading line waits), so a step that answers at once never flickers a busy state; true after it, until it ends. */
export function useShownAfter(active: boolean, ms = SHOW_AFTER_MS): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setShown(true), ms);
    // When the step ends, the next one starts unshown again.
    return () => {
      clearTimeout(timer);
      setShown(false);
    };
  }, [active, ms]);
  return active && shown;
}
