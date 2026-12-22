import { useEffect, useRef, useState } from 'react';

import { useReducedMotion } from '../../state/motion';
import './season.css';

// SPIKE (throwaway): a seasonal layer over the player's own theme. It reads the room's colours from the page, so it
// follows every theme, and lies over the chrome, so Glass and solid get the same decoration.

export type Season = 'christmas' | 'halloween';

/** The season the computer's local date falls in, or null. */
export function seasonOn(d: Date): Season | null {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (m === 10 && day >= 24) return 'halloween';
  if ((m === 12 && day >= 20) || (m === 1 && day <= 6)) return 'christmas';
  return null;
}

function pickSeason(): Season | null {
  const forced = new URLSearchParams(window.location.search).get('season');
  if (forced === 'christmas' || forced === 'halloween') return forced;
  if (forced === 'none') return null;
  return seasonOn(new Date());
}

function token(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

type Flake = { x: number; y: number; size: number; speed: number; phase: number; sway: number; alpha: number };
type Bat = { x: number; y: number; dir: 1 | -1; speed: number; phase: number; scale: number };

// An 11 × 5 bat, two wing frames: 1 is filled.
const BAT = [
  ['10000000001', '11000000011', '01111111110', '00011111000', '00001010000'],
  ['00000000000', '00000000000', '11111111111', '01111111110', '00001010000'],
];

// A 9 × 10 ghost, two frames (the hem waves): 1 is the sheet, 2 an eye.
const GHOST = [
  ['001111100', '011111110', '112111211', '112111211', '111111111', '111111111', '111111111', '111111111', '111111111', '101101101'],
  ['001111100', '011111110', '112111211', '112111211', '111111111', '111111111', '111111111', '111111111', '111111111', '010110110'],
];

// The sleigh and its two reindeer, facing left (where they fly): 1 is the body, 2 the sleigh's red, 3 a lamp.
const REINDEER = ['100100000000', '011000000000', '311100000000', '001111111110', '000111111110', '000100000100', '000100000100'];
const SLEIGH = ['00000000000110', '00000000001111', '22222222222222', '02222222222220', '00222222222200', '10000000000001', '01111111111110'];

/** How bright the top half of Home's picture is, 0 (black) to 1 (white); null when it can't be read. The
    picture is the largest image or canvas on the screen; it is shrunk to 16 × 9 and averaged. */
function readSky(): number | null {
  const main = document.querySelector('main');
  if (!main) return null;
  let best: HTMLImageElement | HTMLCanvasElement | null = null;
  let area = 0;
  main.querySelectorAll('img, canvas').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width * r.height > area) { area = r.width * r.height; best = el as HTMLImageElement | HTMLCanvasElement; }
  });
  const src = best as HTMLImageElement | HTMLCanvasElement | null;
  if (!src || area < 100_000) return null;
  try {
    const probe = document.createElement('canvas');
    probe.width = 16;
    probe.height = 9;
    const c = probe.getContext('2d', { willReadFrequently: true });
    if (!c) return null;
    const sw = src instanceof HTMLImageElement ? src.naturalWidth : src.width;
    const sh = src instanceof HTMLImageElement ? src.naturalHeight : src.height;
    if (!sw || !sh) return null;
    c.drawImage(src, 0, 0, sw, sh / 2, 0, 0, 16, 9);
    const px = c.getImageData(0, 0, 16, 9).data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += (0.2126 * px[i]! + 0.7152 * px[i + 1]! + 0.0722 * px[i + 2]!) / 255;
    return sum / (px.length / 4);
  } catch {
    return null;
  }
}

/** The boxes nothing may fall over: every notice, panel, menu, dialog, key and field on the screen, whole, with room
    around them. A text or key counts with the box it sits on: the nearest ancestor that paints a background and is
    not the screen itself. */
function readHoles(): { clip: DOMRect | null; holes: DOMRect[]; off: boolean } {
  const main = document.querySelector('main');
  if (!main) return { clip: null, holes: [], off: true };
  // Only Home's art carries the season's sky: every other screen is all content (it has the molding), and while a
  // window of the launcher's own is open over the screen (a dialog), the sky goes still and empty behind it.
  const off = main.classList.contains('screen-molding') || document.querySelector('dialog[open], [aria-modal="true"]') !== null;
  const clip = main.getBoundingClientRect();
  const screenArea = clip.width * clip.height;
  const holes: DOMRect[] = [];
  const seen = new Set<Element>();
  const pad = 12;
  const add = (r: DOMRect) => {
    if (r.width > 0 && r.height > 0) holes.push(new DOMRect(r.x - pad, r.y - pad, r.width + pad * 2, r.height + pad * 2));
  };
  const painted = (el: Element) => {
    const cs = getComputedStyle(el);
    const alpha = cs.backgroundColor.startsWith('rgba') ? Number(cs.backgroundColor.split(',')[3]?.replace(')', '') ?? 1) : cs.backgroundColor === 'transparent' ? 0 : 1;
    return alpha > 0.2 || cs.backgroundImage !== 'none';
  };
  const boxOf = (start: Element): Element => {
    for (let el: Element | null = start; el && el !== main; el = el.parentElement) {
      if (el instanceof HTMLCanvasElement) break;
      const r = el.getBoundingClientRect();
      if (r.width * r.height > screenArea * 0.5) break;
      if (painted(el)) return el;
    }
    return start;
  };
  const cover = (el: Element) => {
    const box = boxOf(el);
    if (seen.has(box)) return;
    seen.add(box);
    add(box.getBoundingClientRect());
  };
  // Anything that opens over the screen: notices, menus, popovers, dialogs, wherever they are in the page.
  document.querySelectorAll('[popover], [role="dialog"], [role="menu"], [role="tooltip"], [role="alertdialog"], dialog[open]').forEach((el) => {
    if (seen.has(el)) return;
    seen.add(el);
    add(el.getBoundingClientRect());
  });
  // Activity, opened over Home, is covered whole, from its head to the window's foot.
  main.querySelectorAll('.activity-drawer').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height > 4) add(new DOMRect(r.x, r.y, r.width, clip.bottom - r.y));
  });
  main.querySelectorAll('button, a, input, select, textarea, [role="status"], [role="alert"]').forEach(cover);
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim() || !n.parentElement) continue;
    const box = boxOf(n.parentElement);
    if (box !== n.parentElement || painted(box)) { cover(n.parentElement); continue; }
    // Text straight on the art (Home's title and its line): its own lines.
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) add(r);
  }
  return { clip, holes, off };
}

function useWindowWidth(): number {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

function Particles({ season, still }: { season: Season; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];
    let bats: Bat[] = [];
    let ghosts: Bat[] = [];
    let area = readHoles();
    let readAt = 0;
    // Christmas: a sleigh crosses the sky every 16s and a shooting star falls every 5 to 8s; both start soon after the
    // launcher opens, so the first visit sees them.
    let sleighAt = performance.now() / 1000 + 0.5;
    let starAt = performance.now() / 1000 + 1.2;
    let star = { x: 0, y: 0, born: -99 };
    const ink = token('--color-ink', '#f6f1e7');
    const line = token('--color-line', '#463a2f');
    // Outlines follow the picture: over a dark sky the dark figures get a moonlit rim in the room's ink, and over a
    // bright one the snow and embers get a firmer dark edge.
    let sky: number | null = null;
    let skyAt = -1e9;
    let rim = line;
    let edge = 0.55;
    const seed = () => {
      const area = w * h;
      const count = Math.round(area / (season === 'christmas' ? 7000 : 9000));
      flakes = Array.from({ length: count }, () => {
        const size = season === 'christmas' ? ([2, 2, 3, 3, 4][Math.floor(Math.random() * 5)] ?? 2) : (Math.random() < 0.4 ? 3 : 2);
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          size,
          speed: season === 'christmas' ? 12 + size * 9 : 8 + Math.random() * 14,
          phase: Math.random() * Math.PI * 2,
          sway: 6 + Math.random() * 14,
          alpha: season === 'christmas' ? 0.35 + size * 0.14 : 0.5 + Math.random() * 0.5,
        };
      });
      bats = season === 'halloween'
        ? Array.from({ length: Math.max(3, Math.round(w / 320)) }, (_, i) => ({
            x: Math.random() * w,
            y: 70 + Math.random() * h * 0.45,
            dir: i % 2 ? 1 : -1,
            speed: 28 + Math.random() * 24,
            phase: Math.random() * 10,
            scale: Math.random() < 0.5 ? 3 : 4,
          }))
        : [];
      ghosts = season === 'halloween'
        ? Array.from({ length: Math.max(2, Math.round(w / 600)) }, (_, i) => ({
            x: w * (0.2 + 0.55 * Math.random()),
            y: 120 + Math.random() * h * 0.3,
            dir: i % 2 ? 1 : -1,
            speed: 10 + Math.random() * 8,
            phase: Math.random() * 10,
            scale: 3,
          }))
        : [];
    };
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    };
    resize();
    window.addEventListener('resize', resize);
    const ember = ['#ff8a3d', '#ffb15c', '#b46cff'];
    let last = performance.now();
    let raf = 0;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      const t = now / 1000;
      for (const f of flakes) {
        if (!still) {
          f.y += (season === 'christmas' ? f.speed : -f.speed) * dt;
          if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
          if (f.y < -4) { f.y = h + 4; f.x = Math.random() * w; }
        }
        const x = Math.round(f.x + Math.sin(t * 0.8 + f.phase) * f.sway);
        const y = Math.round(f.y);
        if (season === 'christmas') {
          ctx.fillStyle = ink;
          if (f.phase < 0.45) {
            // One flake in fourteen is a glint: a plus that twinkles in steps.
            ctx.globalAlpha = [1, 0.25, 0.7, 0.25][Math.floor(t * 4 + f.phase * 9) % 4] ?? 1;
            const a = ctx.globalAlpha;
            ctx.globalAlpha = a * edge;
            ctx.fillStyle = '#0b0710';
            ctx.fillRect(x - 3, y - 1, 8, 4);
            ctx.fillRect(x - 1, y - 3, 4, 8);
            ctx.globalAlpha = a;
            ctx.fillStyle = ink;
            ctx.fillRect(x - 2, y, 6, 2);
            ctx.fillRect(x, y - 2, 2, 6);
            continue;
          }
          ctx.globalAlpha = f.alpha;
        } else {
          // Embers flicker in steps, never smoothly.
          ctx.globalAlpha = f.alpha * (Math.floor(t * 6 + f.phase * 3) % 3 === 0 ? 0.35 : 1);
          ctx.fillStyle = ember[Math.floor(f.phase) % ember.length] ?? '#ff8a3d';
        }
        // A one-pixel dark outline, as pixel art has: it keeps snow and embers visible on a bright picture.
        const keep = ctx.fillStyle;
        const a = ctx.globalAlpha;
        ctx.globalAlpha = a * edge;
        ctx.fillStyle = '#0b0710';
        ctx.fillRect(x - 1, y - 1, f.size + 2, f.size + 2);
        ctx.globalAlpha = a;
        ctx.fillStyle = keep;
        ctx.fillRect(x, y, f.size, f.size);
      }
      ctx.globalAlpha = 0.9;
      for (const b of bats) {
        if (!still) {
          b.x += b.dir * b.speed * dt;
          if (b.x > w + 40) b.x = -40;
          if (b.x < -40) b.x = w + 40;
        }
        const frame = BAT[Math.floor(t * 5 + b.phase) % 2] ?? BAT[0]!;
        const bob = Math.round(Math.sin(t * 2 + b.phase) * 6);
        const bx = Math.round(b.x);
        const by = Math.round(b.y) + bob;
        // A one-pixel rim keeps the bat visible: the room's line colour, or its ink over a dark sky.
        ctx.globalAlpha = rim === ink ? 0.55 : 0.9;
        ctx.fillStyle = rim;
        frame.forEach((row, ry) => {
          for (let rx = 0; rx < row.length; rx++) {
            if (row[rx] === '1') ctx.fillRect(bx + rx * b.scale - 1, by + ry * b.scale - 1, b.scale + 2, b.scale + 2);
          }
        });
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = '#0b0710';
        frame.forEach((row, ry) => {
          for (let rx = 0; rx < row.length; rx++) {
            if (row[rx] === '1') ctx.fillRect(bx + rx * b.scale, by + ry * b.scale, b.scale, b.scale);
          }
        });
        ctx.fillStyle = '#ff8a3d';
        ctx.fillRect(bx + 4 * b.scale, by + 3 * b.scale, b.scale, b.scale);
        ctx.fillRect(bx + 6 * b.scale, by + 3 * b.scale, b.scale, b.scale);
      }
      if (season === 'christmas') {
        if (!still && t > starAt) {
          star = { x: w * (0.15 + Math.random() * 0.6), y: 60 + Math.random() * h * 0.2, born: t };
          starAt = t + 5 + Math.random() * 3;
        }
        const age = t - star.born;
        if (age < 0.9) {
          const hx = star.x + age * 520;
          const hy = star.y + age * 190;
          ctx.fillStyle = ink;
          for (let k = 0; k < 14; k++) {
            ctx.globalAlpha = Math.max(0, 1 - k / 14) * (age > 0.6 ? (0.9 - age) / 0.3 : 1);
            ctx.fillRect(Math.round(hx - k * 8), Math.round(hy - k * 3), k < 2 ? 4 : 2, k < 2 ? 4 : 2);
          }
        }
        if (!still && t > sleighAt + 9) sleighAt = t + 7;
        const run = t - sleighAt;
        if (run >= 0 && run < 9) {
          const px = 4;
          const sx = Math.round(w + 40 - run * ((w + 260) / 9));
          const sy = Math.round(h * 0.16 + Math.sin(run * 2.2) * 8 + run * 4);
          const sprite = (rows: string[], ox: number) => rows.forEach((row, ry) => {
            for (let rx = 0; rx < row.length; rx++) {
              const c = row[rx];
              if (c === '0') continue;
              ctx.fillStyle = c === '2' ? token('--color-coral', '#ff5a5f') : c === '3' ? '#ff5a5f' : '#0b0710';
              ctx.fillRect(ox + rx * px, sy + ry * px, px, px);
            }
          });
          // The same rim as the bats, drawn under the team and the sleigh.
          const rimmed = (rows: string[], ox: number) => rows.forEach((row, ry) => {
            for (let rx = 0; rx < row.length; rx++) if (row[rx] !== '0') ctx.fillRect(ox + rx * px - 1, sy + ry * px - 1, px + 2, px + 2);
          });
          ctx.globalAlpha = rim === ink ? 0.55 : 0.9;
          ctx.fillStyle = rim;
          ctx.fillRect(sx + 10 * px - 1, sy + 4 * px - 1, 22 * px + 2, 4);
          rimmed(REINDEER, sx);
          rimmed(REINDEER, sx + 16 * px);
          rimmed(SLEIGH, sx + 32 * px);
          ctx.globalAlpha = 1;
          // the reins
          ctx.fillStyle = '#0b0710';
          ctx.fillRect(sx + 10 * px, sy + 4 * px, 22 * px, 2);
          sprite(REINDEER, sx);
          sprite(REINDEER, sx + 16 * px);
          sprite(SLEIGH, sx + 32 * px);
        }
      }
      for (const g of ghosts) {
        if (!still) {
          g.x += g.dir * g.speed * dt;
          if (g.x > w + 40) g.x = -40;
          if (g.x < -40) g.x = w + 40;
        }
        const frame = GHOST[Math.floor(t * 3 + g.phase) % 2] ?? GHOST[0]!;
        const gx = Math.round(g.x);
        const gy = Math.round(g.y + Math.sin(t * 1.3 + g.phase) * 10);
        // The ghost fades in and out in four steps.
        ctx.globalAlpha = [0.2, 0.45, 0.7, 0.45][Math.floor(t * 1.2 + g.phase) % 4] ?? 0.45;
        ctx.fillStyle = '#0b0710';
        frame.forEach((row, ry) => {
          for (let rx = 0; rx < row.length; rx++) {
            if (row[rx] !== '0') ctx.fillRect(gx + rx * g.scale - 1, gy + ry * g.scale - 1, g.scale + 2, g.scale + 2);
          }
        });
        frame.forEach((row, ry) => {
          for (let rx = 0; rx < row.length; rx++) {
            const c = row[rx];
            if (c === '0') continue;
            ctx.fillStyle = c === '2' ? '#0b0710' : ink;
            ctx.fillRect(gx + rx * g.scale, gy + ry * g.scale, g.scale, g.scale);
          }
        });
      }
      ctx.globalAlpha = 1;
      // Nothing falls on the title bar, the rail, or any text, key or field on the screen.
      if (now - readAt > 300) { area = readHoles(); readAt = now; }
      if (now - skyAt > 2000) {
        sky = readSky();
        skyAt = now;
        rim = sky !== null && sky < 0.28 ? ink : line;
        edge = sky !== null && sky > 0.65 ? 0.85 : 0.55;
      }
      const c = area.clip;
      if (area.off) ctx.clearRect(0, 0, w, h);
      else if (c) {
        ctx.clearRect(0, 0, w, c.top);
        ctx.clearRect(0, 0, c.left, h);
        ctx.clearRect(c.right, 0, w - c.right, h);
        ctx.clearRect(0, c.bottom, w, h - c.bottom);
      }
      for (const r of area.holes) ctx.clearRect(r.x, r.y, r.width, r.height);
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [season, still]);
  return <canvas ref={ref} className="season-particles" aria-hidden="true" />;
}

/** The string of lights (or lanterns) along the title bar's foot: one every 40px, however wide the window is. */
function Garland({ season }: { season: Season }) {
  const width = useWindowWidth();
  const count = Math.max(8, Math.floor(width / 40));
  // The bulbs hang from the screen's own frame line, so the garland adds no line of its own.
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    const main = document.querySelector('main');
    if (main) setTop(main.getBoundingClientRect().top);
  }, [width]);
  return (
    <div className="season-garland" style={top === null ? undefined : { top }} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="season-bulb" data-tone={season === 'christmas' ? i % 4 : i % 2} style={{ ['--i' as string]: i % 3, ['--k' as string]: i }} />
      ))}
    </div>
  );
}

export function SeasonLayer() {
  const [season] = useState(pickSeason);
  const still = useReducedMotion();
  if (!season) return null;
  return (
    <div className="season" data-season={season}>
      <Particles season={season} still={still} />
      <Garland season={season} />
    </div>
  );
}
