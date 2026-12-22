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
    const ink = token('--color-ink', '#f6f1e7');
    const rim = token('--color-line', '#463a2f');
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
          ctx.globalAlpha = f.alpha;
          ctx.fillStyle = ink;
        } else {
          // Embers flicker in steps, never smoothly.
          ctx.globalAlpha = f.alpha * (Math.floor(t * 6 + f.phase * 3) % 3 === 0 ? 0.35 : 1);
          ctx.fillStyle = ember[Math.floor(f.phase) % ember.length] ?? '#ff8a3d';
        }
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
        // A one-pixel rim in the room's line colour keeps the bat visible over a dark room.
        ctx.fillStyle = rim;
        frame.forEach((row, ry) => {
          for (let rx = 0; rx < row.length; rx++) {
            if (row[rx] === '1') ctx.fillRect(bx + rx * b.scale - 1, by + ry * b.scale - 1, b.scale + 2, b.scale + 2);
          }
        });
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
      ctx.globalAlpha = 1;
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
  return (
    <div className="season-garland" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="season-bulb" data-tone={season === 'christmas' ? i % 4 : i % 2} style={{ ['--i' as string]: i % 3 }} />
      ))}
    </div>
  );
}

/** Snow (or fog) heaped along the window's foot, in pixel steps. */
function Ground({ season }: { season: Season }) {
  const width = useWindowWidth();
  const cols = Math.ceil(width / 8);
  const pts: string[] = ['0 100%'];
  for (let i = 0; i <= cols; i++) {
    const h = 3 + ((i * 7919) % 5) + ((i * 104729) % 3);
    const x = (i * 8 * 100) / width;
    pts.push(`${x}% calc(100% - ${h}px)`, `${Math.min(100, ((i + 1) * 8 * 100) / width)}% calc(100% - ${h}px)`);
  }
  pts.push('100% 100%');
  return <div className="season-ground" data-season={season} style={{ clipPath: `polygon(${pts.join(',')})` }} aria-hidden="true" />;
}

export function SeasonLayer() {
  const [season] = useState(pickSeason);
  const still = useReducedMotion();
  if (!season) return null;
  return (
    <div className="season" data-season={season}>
      <Particles season={season} still={still} />
      <Garland season={season} />
      <Ground season={season} />
    </div>
  );
}
