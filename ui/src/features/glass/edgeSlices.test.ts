import { expect, it } from 'vitest';
import { edgeSlices } from './edgeSlices';

// A 200 × 100 picture drawn 2× (400 × 200) at 100, 50 in a 600 × 300 window, on a canvas 10px past each edge.
const slices = edgeSlices({ drawn: { left: 100, top: 50, width: 400, height: 200 }, natural: { width: 200, height: 100 }, window: { width: 600, height: 300 }, over: 10 });
const at = (key: string) => slices.find((s) => s.key === key);

it('draws the picture where Home draws it, so whatever the frame crops off shows under the bars as it really is', () => {
  expect(at('center')).toEqual({ key: 'center', sx: 0, sy: 0, sw: 200, sh: 100, dx: 110, dy: 60, dw: 400, dh: 200 });
});

it('stretches only its last column and row past where the picture really ends, so the seam meets it pixel for pixel', () => {
  // Left of the picture: its first column, stretched across, at the picture's own height.
  expect(at('left')).toEqual({ key: 'left', sx: 0, sy: 0, sw: 1, sh: 100, dx: 0, dy: 60, dw: 110, dh: 200 });
  // Above it: its first row, stretched up.
  expect(at('top')).toEqual({ key: 'top', sx: 0, sy: 0, sw: 200, sh: 1, dx: 110, dy: 0, dw: 400, dh: 60 });
  // The corner takes the corner pixel; the right and bottom edges theirs.
  expect(at('top-left')).toEqual({ key: 'top-left', sx: 0, sy: 0, sw: 1, sh: 1, dx: 0, dy: 0, dw: 110, dh: 60 });
  expect(at('right')).toEqual({ key: 'right', sx: 199, sy: 0, sw: 1, sh: 100, dx: 510, dy: 60, dw: 110, dh: 200 });
  expect(at('bottom')).toEqual({ key: 'bottom', sx: 0, sy: 99, sw: 200, sh: 1, dx: 110, dy: 260, dw: 400, dh: 60 });
});

it('stretches nothing where the picture already reaches past the window', () => {
  const covering = edgeSlices({ drawn: { left: -50, top: -20, width: 800, height: 400 }, natural: { width: 200, height: 100 }, window: { width: 600, height: 300 }, over: 10 });
  expect(covering.map((s) => s.key)).toEqual(['center']);
});
