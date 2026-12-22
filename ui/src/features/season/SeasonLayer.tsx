import { useEffect, useRef } from 'react';

import { useReducedMotion } from '../../state/motion';
import { startScene } from './scene';
import { useSeason } from './season';

/** Christmas and Halloween (Personalize → Seasonal decorations): a garland hangs from every screen's frame, and Home's
 *  art gets its weather and its visitors. It is decoration only: it takes no click, assistive tech never meets it, and
 *  nothing in it passes over words, keys or anything that opens. */
export function SeasonLayer({ home }: { home: boolean }) {
  const season = useSeason();
  const still = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const onHome = useRef(home);
  useEffect(() => {
    onHome.current = home;
  }, [home]);
  useEffect(() => {
    if (!canvas.current || !season) return;
    return startScene(canvas.current, { season, still, home: () => onHome.current });
  }, [season, still]);
  if (!season) return null;
  return <canvas ref={canvas} className="season-scene" data-season={season} aria-hidden="true" />;
}
