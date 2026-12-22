import { useEffect, useRef, useState } from 'react';

import { useReducedMotion } from '../../state/motion';
import { BAT, BOW, bake, FLAKES, GHOST, LEAVES, PUMPKIN, REINDEER, SLEIGH, WITCH, type Sprite } from './sprites';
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
  // Inside the frame line `main` draws round the screen, so nothing touches the rail or the title bar.
  const box = main.getBoundingClientRect();
  const clip = new DOMRect(box.x + 6, box.y + 5, box.width - 6, box.height - 5);
  const screenArea = clip.width * clip.height;
  const holes: DOMRect[] = [];
  const seen = new Set<Element>();
  const pad = 12;
  // A box is cut to its own edge, so a figure passes behind it; text straight on the art gets room round it.
  const add = (r: DOMRect, room = 0) => {
    if (r.width > 0 && r.height > 0) holes.push(new DOMRect(r.x - room, r.y - room, r.width + room * 2, r.height + room * 2));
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
    for (const r of Array.from(range.getClientRects())) add(r, pad);
  }
  return { clip, holes, off };
}

type Bit = { x: number; y: number; depth: 0 | 1 | 2; speed: number; phase: number; sway: number; kind: number };
type Flyer = { x: number; y: number; dir: 1 | -1; speed: number; phase: number; px: number };

const FPS = 30;
const DARK = '#1a1020';
const pick = <T,>(list: T[], i: number): T => list[((Math.floor(i) % list.length) + list.length) % list.length]!;

/** 1 in the open, 0 on a hole, two steps between: the small things thin out before they reach a box. */
function clearance(holes: DOMRect[], x: number, y: number): number {
  let near = Infinity;
  for (const r of holes) {
    const dx = Math.max(r.left - x, 0, x - r.right);
    const dy = Math.max(r.top - y, 0, y - r.bottom);
    near = Math.min(near, Math.max(dx, dy));
  }
  return near < 8 ? 0 : near < 16 ? 0.35 : near < 26 ? 0.7 : 1;
}

function Scene({ season, still }: { season: Season; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const xmas = season === 'christmas';
    const snow = token('--color-ink', '#f6f1e7');
    let w = 0;
    let h = 0;
    let bits: Bit[] = [];
    let bats: Flyer[] = [];
    let ghosts: Flyer[] = [];
    let trail: { x: number; y: number; born: number; kind: number }[] = [];
    let area = readHoles();
    let readAt = 0;
    let skyAt = -1e9;
    let bright = false;
    // Figures carry a dark rim, or a dusky violet one over a dark sky, where a dark rim would be lost.
    let rim = '#7d70a3';
    let passAt = 0.6;
    let starAt = 2;
    let star = { x: 0, y: 0, born: -99 };

    const seed = () => {
      const far = Math.round((w * h) / (xmas ? 9000 : 42000));
      const depths: [Bit['depth'], number][] = [[0, far], [1, Math.round(far * (xmas ? 0.45 : 0.9))], [2, Math.round(far * (xmas ? 0.14 : 0.5))]];
      bits = depths.flatMap(([depth, n]) => Array.from({ length: n }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        depth,
        speed: [16, 30, 46][depth]! * (0.8 + Math.random() * 0.4),
        phase: Math.random() * 100,
        sway: [6, 12, 20][depth]!,
        kind: Math.floor(Math.random() * 4),
      })));
      bats = xmas ? [] : Array.from({ length: Math.max(4, Math.round(w / 260)) }, (_, i) => ({
        x: Math.random() * w, y: 120 + Math.random() * h * 0.36, dir: i % 3 ? -1 : 1, speed: 34 + Math.random() * 34, phase: Math.random() * 10, px: i % 3 === 0 ? 3 : 2,
      }));
      ghosts = xmas ? [] : Array.from({ length: Math.max(2, Math.round(w / 560)) }, (_, i, ) => ({
        x: w * (0.22 + i * 0.36 + Math.random() * 0.08), y: h * (0.3 + 0.12 * (i % 2)), dir: i % 2 ? 1 : -1, speed: 9 + Math.random() * 6, phase: Math.random() * 10, px: 3,
      }));
    };
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      seed();
    };
    const put = (sprite: Sprite, x: number, y: number, px: number, edge: string | null = rim, flip = false) => {
      const img = bake(sprite, px, edge);
      if (!flip) { ctx.drawImage(img, Math.round(x), Math.round(y)); return; }
      ctx.save();
      ctx.translate(Math.round(x) + img.width, Math.round(y));
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    };

    const drawBits = (t: number, dt: number) => {
      // One wind for the whole sky: it breathes, and now and then it gusts.
      const wind = Math.sin(t * 0.23) * 10 + Math.max(0, Math.sin(t * 0.41 + 1)) ** 6 * 60;
      for (const f of bits) {
        f.y += f.speed * dt;
        f.x += wind * (0.4 + f.depth * 0.4) * dt;
        if (f.y > h + 16) { f.y = -16; f.x = Math.random() * w; }
        if (f.x > w + 16) f.x = -16;
        if (f.x < -16) f.x = w + 16;
        const x = Math.round(f.x + Math.sin(t * 0.9 + f.phase) * f.sway);
        const y = Math.round(f.y);
        const open = clearance(area.holes, x, y);
        if (open === 0) continue;
        if (!xmas) {
          ctx.globalAlpha = open * (f.depth === 0 ? 0.75 : 1);
          put(pick(LEAVES[f.kind]!, t * 2.2 + f.phase), x, y, 2, bright ? DARK : null);
          continue;
        }
        if (f.depth === 2) {
          ctx.globalAlpha = open;
          put(pick(FLAKES(snow, '#bcd6f2'), f.kind), x, y, 2, bright ? '#5c7ba6' : null);
          continue;
        }
        const size = f.depth === 0 ? (bright ? 3 : 2) : 4;
        if (bright) {
          // Snow on a bright sky has a blue shade under it and to its right, not a box round it.
          ctx.globalAlpha = open;
          ctx.fillStyle = '#40618f';
          ctx.fillRect(x + 1, y + 1, size + 1, size + 1);
        }
        ctx.globalAlpha = open * (f.depth === 0 && !bright ? 0.6 : 0.95);
        ctx.fillStyle = snow;
        ctx.fillRect(x, y, size, size);
      }
    };

    const drawPass = (t: number, top: number) => {
      // The season's own traveller crosses every 20s: the sleigh, or the witch. Both start soon after the launcher opens.
      const lasts = 11;
      if (t > passAt + lasts) passAt = t + 9;
      const run = (t - passAt) / lasts;
      if (run >= 0) {
        const long = xmas ? 260 : 90;
        const x = w + 20 - run * (w + long + 40);
        const y = top + 74 + Math.sin(t * 1.6) * 6 + (xmas ? 0 : Math.sin(run * 9) * 14);
        const tail = x + long - 14;
        if (trail.length < 90 && Math.random() < 0.8) trail.push({ x: tail, y: y + 30 + Math.random() * 18, born: t, kind: Math.floor(Math.random() * 3) });
        ctx.globalAlpha = 1;
        if (xmas) {
          const lope = (k: number) => Math.round(Math.sin(t * 7 + k) * 2);
          ctx.fillStyle = '#d8343c';
          ctx.fillRect(Math.round(x + 28), Math.round(y + 28), 160, 2);
          put(REINDEER[Math.floor(t * 5) % 2]!, x, y + lope(0), 3);
          put(REINDEER[Math.floor(t * 5 + 1) % 2]!, x + 66, y + lope(2), 3);
          put(SLEIGH, x + 150, y - 6, 3);
        } else put(WITCH, x, y, 3);
      }
      // What it leaves behind: stardust, or sparks off the broom.
      trail = trail.filter((d) => t - d.born < 1.6);
      const dust = xmas ? [snow, '#ffe7a3', '#9fd2ff'] : ['#ff9a4a', '#c08bff', '#ffd98a'];
      for (const d of trail) {
        const age = (t - d.born) / 1.6;
        ctx.globalAlpha = Math.ceil((1 - age) * 4) / 4;
        ctx.fillStyle = dust[d.kind]!;
        const s = age < 0.4 ? 4 : 2;
        ctx.fillRect(Math.round(d.x + age * 14), Math.round(d.y + age * 26), s, s);
      }
    };

    const drawStar = (t: number, top: number) => {
      if (t > starAt) {
        star = { x: w * (0.12 + Math.random() * 0.5), y: top + 40 + Math.random() * h * 0.15, born: t };
        starAt = t + 6 + Math.random() * 5;
      }
      const age = t - star.born;
      if (age > 0.9) return;
      ctx.fillStyle = snow;
      for (let k = 0; k < 16; k++) {
        ctx.globalAlpha = Math.ceil((1 - k / 16) * 4) / 4 * (age > 0.65 ? 0.4 : 1);
        const s = k === 0 ? 6 : k < 5 ? 4 : 2;
        ctx.fillRect(Math.round(star.x + age * 480 - k * 8), Math.round(star.y + age * 180 - k * 3), s, s);
      }
    };

    const drawNight = (t: number, dt: number) => {
      for (const g of ghosts) {
        g.x += g.dir * g.speed * dt;
        if (g.x > w + 50) g.x = -50;
        if (g.x < -50) g.x = w + 50;
        // It comes and goes in steps, and never goes altogether.
        ctx.globalAlpha = pick([0.9, 0.9, 0.9, 0.7, 0.45, 0.7], t * 1.1 + g.phase);
        put(GHOST[Math.floor(t * 2.5 + g.phase) % 2]!, g.x, g.y + Math.sin(t * 1.2 + g.phase) * 12, g.px, rim, g.dir === -1);
      }
      ctx.globalAlpha = 1;
      for (const b of bats) {
        b.x += b.dir * b.speed * dt;
        if (b.x > w + 60) b.x = -60;
        if (b.x < -60) b.x = w + 60;
        put(pick([BAT[0]!, BAT[1]!, BAT[2]!, BAT[1]!], t * 9 + b.phase), b.x, b.y + Math.sin(t * 2.4 + b.phase) * 9, b.px);
      }
    };

    /** The garland, in swags from the screen's frame. It stays above the first row of keys (20px deep) on every screen. */
    const drawGarland = (t: number, clip: DOMRect) => {
      const n = Math.max(4, Math.round(clip.width / 132));
      const span = clip.width / n;
      const y0 = Math.round(clip.top);
      const sag = (x: number) => { const u = (x % span) / span; return 4 * u * (1 - u); };
      ctx.globalAlpha = 1;
      if (xmas) {
        // Fir: two greens in a fixed scatter of needles, dusted with snow on top.
        const greens = ['#2f6b3c', '#3f8a4a', '#24543a'];
        for (let i = 0; i * 2 < clip.width; i++) {
          const x = Math.round(clip.left) + i * 2;
          const y = y0 + Math.round((sag(i * 2) * 7) / 2) * 2;
          const r = (i * 7919) % 11;
          ctx.fillStyle = greens[r % 3]!;
          ctx.fillRect(x, y - (r % 2) * 2, 2, 6 + (r % 4) * 2 - (r % 2) * 2);
          if (r < 4) { ctx.fillStyle = snow; ctx.fillRect(x, y - (r % 2) * 2, 2, 2); }
        }
        const lamps: [string, string][] = [['#ff5a5f', '#ffb3b0'], ['#ffc94a', '#fff0b8'], ['#5cb3f0', '#cfeaff'], ['#7ccf5a', '#dcf7c8']];
        const total = n * 4;
        for (let i = 0; i < total; i++) {
          if (i % 4 === 0) continue;
          const at = (i / 4) * span;
          const x = Math.round(clip.left + at) - 3;
          const y = y0 + Math.round(sag(at) * 7) + 5;
          const [lamp, hot] = lamps[(i * 3) % 4]!;
          // Two lights in three are on, and the dark one walks along the wire.
          const on = still || (Math.floor(t * 1.6) + i) % 3 !== 0;
          if (on) { ctx.globalAlpha = 0.28; ctx.fillStyle = lamp; ctx.fillRect(x - 2, y, 10, 8); ctx.fillRect(x, y - 2, 6, 12); }
          ctx.globalAlpha = on ? 1 : 0.55;
          ctx.fillStyle = '#24543a';
          ctx.fillRect(x + 2, y - 2, 2, 2);
          ctx.fillStyle = lamp;
          ctx.fillRect(x, y, 6, 6);
          ctx.fillRect(x + 2, y + 6, 2, 2);
          if (on) { ctx.fillStyle = hot; ctx.fillRect(x + 2, y + 2, 2, 2); }
        }
        ctx.globalAlpha = 1;
        for (let i = 1; i < n; i++) put(BOW, clip.left + i * span - 8, y0 - 3, 2, DARK);
        return;
      }
      ctx.fillStyle = '#6b4a86';
      for (let i = 0; i * 2 < clip.width; i++) ctx.fillRect(Math.round(clip.left) + i * 2, y0 + Math.round((sag(i * 2) * 6) / 2) * 2, 2, 2);
      const flags = ['#f27a24', '#8451c2', '#f1e4cf'];
      for (let i = 0; i < n * 6; i++) {
        if (i % 6 === 0) continue;
        const at = (i / 6) * span;
        const x = Math.round(clip.left + at) - 5;
        const y = y0 + Math.round(sag(at) * 6) + 2;
        ctx.fillStyle = flags[i % 3]!;
        for (let k = 0; k < 5; k++) ctx.fillRect(x + k, y + k * 2, 10 - k * 2, 2);
      }
      for (let i = 1; i < n; i++) {
        // Each candle gutters at its own pace.
        const beat = Math.sin(t * 3.1 + i * 2.7) + Math.sin(t * 7.3 + i * 5.1);
        put(PUMPKIN[still || beat > -0.7 ? 0 : beat > -1.5 ? 1 : 2]!, clip.left + i * span - 10, y0 - 3, 2, DARK);
      }
    };

    const start = performance.now();
    let last = start;
    let raf = 0;
    let timer = 0;
    const draw = (now: number) => {
      if (!still) raf = requestAnimationFrame(draw);
      if (!still && now - last < 1000 / FPS - 2) return;
      const dt = still ? 0 : Math.min(0.06, (now - last) / 1000);
      const t = still ? 0 : (now - start) / 1000;
      last = now;
      if (still || now - readAt > 250) { area = readHoles(); readAt = now; }
      if (still || now - skyAt > 2000) {
        const sky = readSky();
        skyAt = now;
        bright = sky !== null && sky > 0.55;
        rim = sky !== null && sky > 0.3 ? DARK : '#7d70a3';
      }
      ctx.clearRect(0, 0, w, h);
      const { clip } = area;
      if (!clip) return;
      if (!area.off) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(clip.left, clip.top, clip.width, clip.height);
        ctx.clip();
        if (xmas) drawStar(t, clip.top);
        else drawNight(t, dt);
        drawPass(t, clip.top);
        drawBits(t, dt);
        for (const r of area.holes) ctx.clearRect(r.x, r.y, r.width, r.height);
        ctx.restore();
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(clip.left, clip.top - 4, clip.width, 40);
      ctx.clip();
      drawGarland(t, clip);
      ctx.restore();
    };
    resize();
    const onResize = () => { resize(); area = readHoles(); if (still) draw(performance.now()); };
    window.addEventListener('resize', onResize);
    // Without animations the scene is one still picture, checked twice a second for what opened over it.
    if (still) { draw(start); timer = window.setInterval(() => draw(performance.now()), 500); }
    else raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [season, still]);
  return <canvas ref={ref} className="season-scene" aria-hidden="true" />;
}

export function SeasonLayer() {
  const [season] = useState(pickSeason);
  const still = useReducedMotion();
  if (!season) return null;
  return <Scene season={season} still={still} />;
}
