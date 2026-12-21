export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** One `drawImage` of the picture onto the glass canvas: from the picture's `s*` box to the canvas's `d*` box. */
export interface Slice {
  key: string;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/**
 * Glass on Home: how to paint the picture behind the window so the bars carry Home's art on exactly. The picture goes
 * where Home draws it (`drawn`, window coordinates), so what Home's frame crops off shows under the bars as it really is.
 * Only past where the picture itself ends are its last column, row or corner pixel stretched out to the canvas's edge,
 * so they meet it pixel for pixel. The canvas reaches `over` past each side of the window.
 */
export function edgeSlices({ drawn, natural, window: win, over }: { drawn: Rect; natural: { width: number; height: number }; window: { width: number; height: number }; over: number }): Slice[] {
  const left = drawn.left + over;
  const top = drawn.top + over;
  const right = left + drawn.width;
  const bottom = top + drawn.height;
  const width = win.width + 2 * over;
  const height = win.height + 2 * over;
  // Along each axis: before the picture (its first line stretched), the picture, and after it (its last line stretched).
  const across = [
    { name: 'left', from: 0, to: left, s: 0, sw: 1 },
    { name: '', from: left, to: right, s: 0, sw: natural.width },
    { name: 'right', from: right, to: width, s: natural.width - 1, sw: 1 },
  ];
  const down = [
    { name: 'top', from: 0, to: top, s: 0, sh: 1 },
    { name: '', from: top, to: bottom, s: 0, sh: natural.height },
    { name: 'bottom', from: bottom, to: height, s: natural.height - 1, sh: 1 },
  ];
  const slices: Slice[] = [];
  for (const y of down) {
    for (const x of across) {
      if (x.to <= x.from || y.to <= y.from) continue;
      const key = [y.name, x.name].filter(Boolean).join('-') || 'center';
      // The picture itself is drawn whole at its place; the canvas crops it.
      const dx = x.name ? x.from : left;
      const dy = y.name ? y.from : top;
      const dw = x.name ? x.to - x.from : drawn.width;
      const dh = y.name ? y.to - y.from : drawn.height;
      slices.push({ key, sx: x.s, sy: y.s, sw: x.sw, sh: y.sh, dx, dy, dw, dh });
    }
  }
  // The picture first, then what stretches out from it.
  return slices.sort((a, b) => Number(b.key === 'center') - Number(a.key === 'center'));
}
