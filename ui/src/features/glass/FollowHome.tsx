import { useLayoutEffect, useRef } from 'react';
import { edgeSlices } from './edgeSlices';
import type { HomeArt } from './homeArt';

/** How far the glass art reaches past the window's edges (app.css, `.glass-backdrop > *`: `inset: -3rem`). */
const OVERSHOOT_REM = 3;

/**
 * Glass on Home: Home's own picture painted behind the window exactly where Home draws it, so under the bars is the part
 * of the picture that really goes there; past where the picture ends, its edge stretched out (edgeSlices). The canvas is
 * blurred like any glass art and dimmed as the marquee behind the bars was (app.css), so the bars are as dark as before.
 */
export function FollowHome({ art }: { art: HomeArt }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const el = canvas.current;
    const context = el?.getContext('2d');
    if (!el || !context) return;
    let cancelled = false;
    const picture = new Image();
    picture.decoding = 'async';
    picture.src = art.src;
    const paint = () => {
      if (cancelled) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const over = OVERSHOOT_REM * rem;
      el.width = Math.round(window.innerWidth + 2 * over);
      el.height = Math.round(window.innerHeight + 2 * over);
      context.imageSmoothingEnabled = true;
      for (const s of edgeSlices({ drawn: art.drawn, natural: art.natural, window: { width: window.innerWidth, height: window.innerHeight }, over })) {
        context.drawImage(picture, s.sx, s.sy, s.sw, s.sh, s.dx, s.dy, s.dw, s.dh);
      }
    };
    if (picture.complete && picture.naturalWidth) paint();
    else picture.addEventListener('load', paint, { once: true });
    return () => {
      cancelled = true;
    };
  }, [art]);
  return <canvas ref={canvas} data-follow className="glass-follow" />;
}
