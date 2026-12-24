import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CELL, COLS, discPath, layerPath, marqueeScene } from './marqueeScene';
import { useArtPalette } from './palette';
import type { BannerEdges } from '../ipc/schema';
import { bannerBox, leavesEdges } from './bannerLayout';
import { usePixelEdges } from './pixelEdges';
import { pixelUpscale } from './upscale';

const W = COLS * CELL; // 480
const H = 270;
const ROWS = H / CELL; // 33.75

/** Over a banner, laminate bands darken it down to the floor, so the name and the plates below it never depend on how
 *  bright the art is. They are half a cell tall and start faint, so none of their edges shows on a clear sky: from
 *  `SCRIM_TOP` they reach `SCRIM_FULL` where the name stands. */
const SCRIM_TOP = 80;
const SCRIM_FULL = 176;
const SCRIM_BAND = CELL / 2;
const SCRIM_STEPS = (SCRIM_FULL - SCRIM_TOP) / SCRIM_BAND + 1;
const SCRIM = Array.from({ length: SCRIM_STEPS }, (_, i) => ({
  y: SCRIM_TOP + i * SCRIM_BAND,
  height: i === SCRIM_STEPS - 1 ? H - SCRIM_FULL : SCRIM_BAND,
  opacity: Number((0.6 * ((i + 1) / SCRIM_STEPS) ** 1.5).toFixed(3)),
}));

/** The instance's backlit marquee: a lamp blooms behind the horizon, the hills stand in silhouette
 *  with lit rims, and a fine grille lies over the panel unless the player turned Scanlines off. In attract mode the hills drift in slow
 *  parallax; `dimmed` snaps the panel down while the game has the player's attention. */
export function Marquee({
  seed,
  attract,
  dimmed = false,
  banner = null,
  focus = null,
  zoom = null,
  edges = null,
  aspect = null,
  onBannerSettled,
  className,
}: {
  seed: string;
  attract: boolean;
  dimmed?: boolean;
  /** A pack's own art (a data: URL). It replaces the generated sky and hills; the scrim, grille and vignette stay over it. */
  banner?: string | null;
  /** Which point of the banner stays in view, in percent (CSS `object-position`). Null keeps the default, the bottom middle. */
  focus?: { x: number; y: number } | null;
  /** How big the banner is drawn: its height in percent of the panel's. Null keeps the plain cover. */
  zoom?: number | null;
  /** What fills the panel around a zoomed banner that leaves edges: its dark ground (null or dark), or the banner as big dark pixels. */
  edges?: BannerEdges | null;
  /** The panel's shape when the zoom was chosen (width per 1000 of height), so another shape shows what was framed
   *  whole instead of zooming in. Null is 3:2. */
  aspect?: number | null;
  /** Called with the banner's src once it is drawn or has failed (Home keeps the window hidden until then). */
  onBannerSettled?: (src: string) => void;
  className?: string;
}) {
  // The theme's own colours: the same landscape in every room, lit like that room.
  const palette = useArtPalette();
  const scene = useMemo(() => marqueeScene(seed, palette), [seed, palette]);
  // A banner that fails to decode gives the panel back to the generated scene.
  const [failed, setFailed] = useState<string | null>(null);
  const art = banner && banner !== failed ? banner : null;
  // The banner's own size, keyed by its src, decides hard pixels (blown-up pixel art) or smooth scaling.
  const [natural, setNatural] = useState<{ src: string; width: number; height: number } | null>(null);
  const id = useId().replace(/:/g, '');
  const frame = useRef<HTMLDivElement>(null);
  // The panel is anchored at the bottom, so a short panel (the drawer open) crops the sky from the top.
  // Keep the lamp the same relative distance below the visible top so it is never cut into a sliver.
  const [visible, setVisible] = useState(H);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry?.contentRect ?? { width: 0, height: 0 };
      if (width > 0 && height > 0) {
        setVisible(Math.min(H, (W * height) / width));
        setBox({ width, height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const sunX = (scene.sun.x + 4) * CELL;
  const fullSunY = (scene.sun.y + 4) * CELL;
  // Never closer to the visible top than its own radius plus a cell: on a short panel it sets behind the hills whole.
  const sunY = Math.max(H - visible + fullSunY * (visible / H), H - visible + 5 * CELL);
  // A chosen zoom is sized and placed here, from the panel's and the picture's own sizes.
  const measured = natural?.src === art && box.width > 0 ? natural : null;
  const placed = art && zoom !== null && measured ? bannerBox(box, measured, zoom, focus, aspect === null ? undefined : aspect / 1000) : null;
  const drawn = placed ?? box;
  const pixels = usePixelEdges(art && edges === 'pixel' && placed && leavesEdges(box, placed) ? art : null);
  return (
    <div ref={frame} className={`marquee ${className ?? ''}`} data-dimmed={dimmed || undefined} aria-hidden="true">
      {pixels && <img src={pixels} alt="" className="marquee-edges" draggable={false} />}
      {art && (
        <img
          src={art}
          alt=""
          className="marquee-banner"
          style={
            placed
              ? { left: `${placed.left}px`, top: `${placed.top}px`, width: `${placed.width}px`, height: `${placed.height}px` }
              : focus
                ? { objectPosition: `${focus.x}% ${focus.y}%` }
                : undefined
          }
          draggable={false}
          data-zoomed={placed ? '' : undefined}
          data-upscale={natural?.src === art && pixelUpscale(natural, drawn) ? '' : undefined}
          onLoad={(e) => {
            setNatural({ src: art, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight });
            onBannerSettled?.(art);
          }}
          onError={() => {
            setFailed(art);
            onBannerSettled?.(art);
          }}
        />
      )}
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" className="h-full w-full">
        <defs>
          <radialGradient id={`${id}-bloom`} cx={sunX} cy={sunY} r={W * 0.62} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={scene.glow} stopOpacity="0.7" />
            <stop offset="0.3" stopColor={scene.glow} stopOpacity="0.26" />
            <stop offset="1" stopColor={scene.glow} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-vignette`} cx="50%" cy="45%" r="75%">
            <stop offset="0.55" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.55" />
          </radialGradient>
          <pattern id={`${id}-grille`} width="3" height="3" patternUnits="userSpaceOnUse">
            <rect width="3" height="1" fill="#000" fillOpacity="0.1" />
          </pattern>
        </defs>
        {!art && <rect width={W} height={H} fill={scene.sky} />}
        {!art && <rect width={W} height={H} fill={`url(#${id}-bloom)`} />}
        {!art && (
          <path
            d={discPath(scene.sun.x + 4, scene.sun.y + 4, 4)}
            transform={`translate(0 ${Math.round((sunY - fullSunY) / CELL) * CELL})`}
            fill={scene.sun.color}
            shapeRendering="crispEdges"
          />
        )}
        {!art &&
          scene.layers.map((layer, i) => (
            <g
              key={i}
              className="marquee-layer"
              shapeRendering="crispEdges"
              style={{ animationDuration: `${layer.duration}s`, animationPlayState: attract ? 'running' : 'paused' }}
            >
              <path d={layerPath(layer.heights, ROWS, 0, false) + layerPath(layer.heights, ROWS, COLS, false)} fill={layer.body} />
              <path d={layerPath(layer.heights, ROWS, 0, true) + layerPath(layer.heights, ROWS, COLS, true)} fill={layer.rim} />
            </g>
          ))}
        {art && (
          <g shapeRendering="crispEdges" style={{ fill: 'var(--color-ground)' }}>
            {SCRIM.map(({ y, height, opacity }) => (
              <rect key={y} y={y} width={W} height={height} fillOpacity={opacity} />
            ))}
          </g>
        )}
        {/* The player can turn it off (Personalize → Scanlines; app.css). */}
        <rect className="marquee-grille" width={W} height={H} fill={`url(#${id}-grille)`} />
        <rect width={W} height={H} fill={`url(#${id}-vignette)`} />
      </svg>
    </div>
  );
}
