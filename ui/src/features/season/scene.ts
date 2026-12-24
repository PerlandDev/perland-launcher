import { BAT, BOW, bake, flakesOf, GHOST, LEAVES, PUMPKIN, REINDEER, SLEIGH, WITCH, type Sprite } from './sprites';
import type { Season } from './season';
import { clearance, readBrightness, readStage, type Stage } from './stage';

// Christmas and Halloween over Home's art, and a garland along the frame of every screen. One canvas, redrawn at most
// 30 times a second on Home and four elsewhere, and not at all while a game has the player's attention.

type Bit = { x: number; y: number; depth: 0 | 1 | 2; speed: number; phase: number; sway: number; kind: number };
type Flyer = { x: number; y: number; dir: 1 | -1; speed: number; phase: number; px: number };

const SKY_MS = 1000 / 30;
const GARLAND_MS = 250;
const STAGE_MS = 250;
/** The soonest a change on the screen is looked at again: a log pouring in changes it many times a second. */
const CHANGE_MS = 60;
const PICTURE_MS = 2000;
const SNOW = '#f6f1e7';
const DARK = '#1a1020';
const DUSK = '#7d70a3';

function pick<T>(list: readonly T[], i: number): T {
  return list[((Math.floor(i) % list.length) + list.length) % list.length]!;
}

export interface SceneOptions {
  season: Season;
  /** The player turned the launcher's animations off: one still picture, kept clear of what opens over it. */
  still: boolean;
  /** Whether Home is showing, asked at every look. */
  home: () => boolean;
}

/** Draws the season on `canvas` until the returned function is called. */
export function startScene(canvas: HTMLCanvasElement, { season, still, home }: SceneOptions): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const xmas = season === 'christmas';
  let snow = SNOW;
  let flakes = flakesOf(snow);
  let w = 0;
  let h = 0;
  let bits: Bit[] = [];
  let bats: Flyer[] = [];
  let ghosts: Flyer[] = [];
  let trail: { x: number; y: number; born: number; kind: number }[] = [];
  let stage: Stage = { frame: null, holes: [], sky: false, covered: false };
  let stageAt = -1e9;
  let pictureAt = -1e9;
  let bright = false;
  // Figures carry a dark rim, or a dusky violet one over a dark sky, where a dark rim would be lost.
  let rim = DUSK;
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
    ghosts = xmas ? [] : Array.from({ length: Math.max(2, Math.round(w / 560)) }, (_, i) => ({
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
      const open = clearance(stage.holes, x, y);
      if (open === 0) continue;
      if (!xmas) {
        ctx.globalAlpha = open * (f.depth === 0 ? 0.75 : 1);
        put(pick(LEAVES[f.kind]!, t * 2.2 + f.phase), x, y, 2, bright ? DARK : null);
        continue;
      }
      if (f.depth === 2) {
        ctx.globalAlpha = open;
        put(pick(flakes, f.kind), x, y, 2, bright ? '#5c7ba6' : null);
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
  const drawGarland = (t: number, frame: DOMRect) => {
    const n = Math.max(4, Math.round(frame.width / 132));
    const span = frame.width / n;
    const y0 = Math.round(frame.top);
    const sag = (x: number) => { const u = (x % span) / span; return 4 * u * (1 - u); };
    ctx.globalAlpha = 1;
    if (xmas) {
      // Fir: two greens in a fixed scatter of needles, dusted with snow on top.
      const greens = ['#2f6b3c', '#3f8a4a', '#24543a'];
      for (let i = 0; i * 2 < frame.width; i++) {
        const x = Math.round(frame.left) + i * 2;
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
        const x = Math.round(frame.left + at) - 3;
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
      for (let i = 1; i < n; i++) put(BOW, frame.left + i * span - 8, y0 - 3, 2, DARK);
      return;
    }
    ctx.fillStyle = '#6b4a86';
    for (let i = 0; i * 2 < frame.width; i++) ctx.fillRect(Math.round(frame.left) + i * 2, y0 + Math.round((sag(i * 2) * 6) / 2) * 2, 2, 2);
    const flags = ['#f27a24', '#8451c2', '#f1e4cf'];
    for (let i = 0; i < n * 6; i++) {
      if (i % 6 === 0) continue;
      const at = (i / 6) * span;
      const x = Math.round(frame.left + at) - 5;
      const y = y0 + Math.round(sag(at) * 6) + 2;
      ctx.fillStyle = flags[i % 3]!;
      for (let k = 0; k < 5; k++) ctx.fillRect(x + k, y + k * 2, 10 - k * 2, 2);
    }
    for (let i = 1; i < n; i++) {
      // Each candle gutters at its own pace.
      const beat = Math.sin(t * 3.1 + i * 2.7) + Math.sin(t * 7.3 + i * 5.1);
      put(PUMPKIN[still || beat > -0.7 ? 0 : beat > -1.5 ? 1 : 2]!, frame.left + i * span - 10, y0 - 3, 2, DARK);
    }
  };

  const start = performance.now();
  let last = start;
  let raf = 0;
  let timer = 0;
  // Something came in or opened since the last look.
  let changed = false;

  const draw = (now: number) => {
    const dt = still ? 0 : Math.min(0.06, (now - last) / 1000);
    const t = still ? 0 : (now - start) / 1000;
    last = now;
    if (still || !stage.sky || now - stageAt >= (changed ? CHANGE_MS : STAGE_MS)) {
      changed = false;
      stage = readStage(home());
      stageAt = now;
    }
    if (now - pictureAt >= PICTURE_MS) {
      const light = readBrightness();
      pictureAt = now;
      bright = light !== null && light > 0.55;
      rim = light !== null && light > 0.3 ? DARK : DUSK;
      const ink = getComputedStyle(document.documentElement).getPropertyValue('--color-ink').trim() || SNOW;
      if (ink !== snow) {
        snow = ink;
        flakes = flakesOf(ink);
      }
    }
    ctx.clearRect(0, 0, w, h);
    const { frame, holes, sky, covered } = stage;
    if (!frame) return;
    ctx.save();
    ctx.beginPath();
    // The bows and pumpkins stand a little over the frame line, but not over Activity's own edge.
    const top = covered ? frame.top + 1 : frame.top - 4;
    ctx.rect(frame.left, top, frame.width, frame.bottom - top);
    ctx.clip();
    if (sky) {
      if (xmas) drawStar(t, frame.top);
      else drawNight(t, dt);
      drawPass(t, frame.top);
      drawBits(t, dt);
      for (const r of holes) ctx.clearRect(r.x, r.y, r.width, r.height);
    }
    drawGarland(t, frame);
    ctx.restore();
  };

  /** The next look: at the sky's pace on Home, at the lights' elsewhere. An animation frame, so a hidden window rests. */
  const next = () => {
    timer = window.setTimeout(() => {
      raf = requestAnimationFrame((now) => {
        draw(now);
        next();
      });
    }, still ? GARLAND_MS * 2 : stage.sky ? SKY_MS - 8 : GARLAND_MS);
  };
  const onResize = () => {
    resize();
    stageAt = -1e9;
    draw(performance.now());
  };
  resize();
  draw(start);
  next();
  // Redrawn before the change itself is painted, so nothing is ever seen over what has just come in.
  const watch = new MutationObserver(() => {
    changed = true;
    const now = performance.now();
    if (now - stageAt >= CHANGE_MS) draw(now);
  });
  const main = document.querySelector('main');
  if (main) watch.observe(main, { childList: true, subtree: true });
  window.addEventListener('resize', onResize);
  return () => {
    watch.disconnect();
    window.clearTimeout(timer);
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
  };
}
