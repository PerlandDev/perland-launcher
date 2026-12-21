import { act, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { renderApp } from '../../test/backend';
import { GlassBackdrop } from './GlassBackdrop';
import { drawnBox, setHomeArt } from './homeArt';

const picture = (box: { x: number; y: number; width: number; height: number }, natural: [number, number], extra: { zoomed?: boolean; position?: string } = {}) =>
  ({
    naturalWidth: natural[0],
    naturalHeight: natural[1],
    getBoundingClientRect: () => DOMRect.fromRect(box),
    hasAttribute: (name: string) => name === 'data-zoomed' && Boolean(extra.zoomed),
    style: {},
    _position: extra.position ?? '50% 100%',
  }) as unknown as HTMLImageElement & { _position: string };

it("finds where Home draws its picture: a cover's box from its object-position, a chosen zoom's box as it is", () => {
  // 1920 × 1080 covering a 1000 × 800 frame at 245, 44: scaled to 800px tall, 1422px wide, its bottom middle in view.
  const cover = drawnBox(picture({ x: 245, y: 44, width: 1000, height: 800 }, [1920, 1080]), () => '50% 100%');
  expect(cover).toEqual({ left: 245 + (1000 - 1920 * (800 / 1080)) / 2, top: 44, width: 1920 * (800 / 1080), height: 800 });
  // Its left kept in view instead.
  expect(drawnBox(picture({ x: 245, y: 44, width: 1000, height: 800 }, [1920, 1080]), () => '0% 100%')?.left).toBe(245);
  // A zoom the player chose is drawn in its own box.
  expect(drawnBox(picture({ x: 300, y: 60, width: 700, height: 400 }, [1920, 1080], { zoomed: true }), () => '50% 100%')).toEqual({ left: 300, top: 60, width: 700, height: 400 });
  // Not decoded yet: nothing to follow.
  expect(drawnBox(picture({ x: 0, y: 0, width: 10, height: 10 }, [0, 0]), () => '50% 100%')).toBeNull();
});

it("paints Home's picture behind the bars once Home has said where it is, and the plain art otherwise", async () => {
  renderApp(<GlassBackdrop home />);
  await screen.findByText((_, el) => el?.classList.contains('glass-backdrop') ?? false, undefined, { timeout: 3000 }).catch(() => null);
  const backdrop = () => document.querySelector('.glass-backdrop');
  await act(async () => setHomeArt({ src: 'data:image/png;base64,AAAA', drawn: { left: 245, top: 44, width: 1422, height: 800 }, natural: { width: 1920, height: 1080 } }));
  expect(backdrop()?.querySelector('canvas[data-follow]')).not.toBeNull();
  await act(async () => setHomeArt(null));
  expect(backdrop()?.querySelector('canvas')).toBeNull();
  expect(backdrop()?.querySelector('svg')).not.toBeNull();
});
