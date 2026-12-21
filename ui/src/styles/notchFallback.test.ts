import { describe, expect, it } from 'vitest';
import { generateNotchFallback, notchPaint, parseShadows } from './notchFallback';

describe('parseShadows', () => {
  it('reads each shadow: inset, offsets, spread and its colour', () => {
    expect(parseShadows('inset 0 2px 0 rgb(0 0 0 / 0.45), inset 0 0 0 1px var(--color-line)')).toEqual([
      { inset: true, x: '0', y: '2px', blur: '0', spread: '0', color: 'rgb(0 0 0 / 0.45)' },
      { inset: true, x: '0', y: '0', blur: '0', spread: '1px', color: 'var(--color-line)' },
    ]);
    expect(parseShadows('0 var(--step) 0 var(--base)')).toEqual([
      { inset: false, x: '0', y: 'var(--step)', blur: '0', spread: '0', color: 'var(--base)' },
    ]);
    expect(parseShadows('none')).toEqual([]);
  });
});

describe('notchPaint', () => {
  it('cuts the four corner squares when nothing else is drawn', () => {
    const paint = notchPaint([]);
    expect(paint.boxShadow).toBe('none');
    expect(paint.layers).toEqual([]);
    expect(paint.clip).toContain('evenodd');
    expect(paint.clip.match(/var\(--fb-n\)/g)!.length).toBeGreaterThan(8);
  });

  it('draws a ring as twelve strips along the notched edge, and no inset shadow', () => {
    const paint = notchPaint(parseShadows('inset 0 0 0 1px var(--color-line)'));
    expect(paint.boxShadow).toBe('none');
    expect(paint.layers).toHaveLength(12);
    // WebKitGTK rounds each strip to the pixel on its own, so a strip ending at a fractional edge comes up short and a
    // 1px piece set in from one can vanish: every strip runs from a box edge and ends inside the cut corner, which
    // trims it, and no two overlap outside the cut (a ring may be translucent).
    expect(paint.layers.slice(0, 4).map((l) => [l.size, l.position])).toEqual([
      ['100% 1px', 'left 0 top 0'],
      ['100% 1px', 'left 0 bottom 0'],
      ['1px 100%', 'left 0 top 0'],
      ['1px 100%', 'right 0 top 0'],
    ]);
    expect(paint.layers.slice(4, 6).map((l) => [l.size, l.position])).toEqual([
      ['calc(var(--fb-n) + 1px) calc(var(--fb-n) - 1px)', 'left 0 top 1px'],
      ['var(--fb-n) 1px', 'left 1px top var(--fb-n)'],
    ]);
    expect(new Set(paint.layers.map((l) => l.color))).toEqual(new Set(['var(--color-line)']));
  });

  it('draws an inset top shade along the top edge and under both top steps, above the ring', () => {
    const paint = notchPaint(parseShadows('inset 0 2px 0 rgb(0 0 0 / 0.45), inset 0 0 0 1px var(--color-line)'));
    expect(paint.layers).toHaveLength(3 + 12);
    expect(paint.layers.slice(0, 3).every((l) => l.color === 'rgb(0 0 0 / 0.45)')).toBe(true);
    expect(paint.layers[0]).toMatchObject({ size: '100% 2px', position: 'left 0 top 0' });
    expect(paint.layers[1]).toMatchObject({ size: 'var(--fb-n) 2px', position: 'left 0 top var(--fb-n)' });
  });

  it('keeps a step and colours the face corners it shows through', () => {
    const paint = notchPaint(parseShadows('0 var(--step) 0 var(--base)'));
    expect(paint.boxShadow).toBe('0 var(--step) 0 var(--base)');
    expect(paint.layers).toEqual([
      { color: 'var(--base)', size: 'var(--fb-n) min(var(--fb-n), var(--step))', position: 'left 0 bottom calc(var(--fb-n) - min(var(--fb-n), var(--step)))' },
      { color: 'var(--base)', size: 'var(--fb-n) min(var(--fb-n), var(--step))', position: 'right 0 bottom calc(var(--fb-n) - min(var(--fb-n), var(--step)))' },
    ]);
    expect(paint.clip).toContain('calc(100% + var(--step))');
  });

  it('keeps the strips of an inset ring out of the bottom cut corners where a step shows through them', () => {
    const paint = notchPaint(parseShadows('inset 0 0 0 1px var(--color-line), 0 4px 0 var(--color-dirt-deep)'));
    const [top, bottom, left] = paint.layers;
    expect([top!.size, top!.position]).toEqual(['100% 1px', 'left 0 top 0']);
    expect([bottom!.size, bottom!.position]).toEqual(['calc(100% - 2 * var(--fb-n)) 1px', 'left var(--fb-n) bottom 0']);
    expect([left!.size, left!.position]).toEqual(['1px calc(100% - var(--fb-n))', 'left 0 top 0']);
    expect(paint.layers.filter((l) => l.position.includes('bottom') && l.size.startsWith('calc(var(--fb-n) + 1px)'))).toEqual([]);
  });

  it('keeps the empty step of a pressed key, which draws nothing, so the press still animates', () => {
    const paint = notchPaint(parseShadows('0 0 0 var(--base)'));
    expect(paint.boxShadow).toBe('0 0 0 var(--base)');
    expect(paint.clip).toBe(notchPaint([]).clip);
    expect(paint.layers).toEqual([]);
  });

  // WebView2 notches an outer ring as deep as the box, from the ring's own edge: its cut is 1px further out and 1px
  // shallower, and the ring steps in along the box's notch, through the box's cut corner (measured, 2026-12-21).
  it('cuts the corner of an outer ring as deep as the box, and draws its step inside the cut corner of the box', () => {
    const paint = notchPaint(parseShadows('0 0 0 1px var(--color-line)'));
    expect(paint.boxShadow).toBe('0 0 0 1px var(--color-line)');
    expect(paint.clip).toContain('-1px -1px, calc(var(--fb-n) - 1px) -1px');
    // The ring's step fills the box's cut corner but for the ring's own cut: one square from the corner, trimmed by it.
    expect(paint.layers).toHaveLength(4);
    expect(paint.layers[0]).toEqual({ color: 'var(--color-line)', size: 'var(--fb-n) var(--fb-n)', position: 'left 0 top 0' });
  });

  // Under a ring, WebView2's step leaves the ring's own step showing below the box at each bottom corner. A step
  // drawn as one rectangle would cover it, so it is drawn as two: narrowed by the notch at full depth, and full width
  // only as far as it reaches past the notch.
  it('draws a step over an outer ring as two rectangles that leave the ring its step', () => {
    const paint = notchPaint(parseShadows('0 6px 0 var(--color-dirt-deep), 0 0 0 1px var(--color-line)'));
    expect(paint.boxShadow).toBe(
      '0 calc(6px + var(--fb-n)) 0 calc(-1 * var(--fb-n)) var(--color-dirt-deep), ' +
        '0 max(0px, 6px - var(--fb-n)) 0 var(--color-dirt-deep), 0 0 0 1px var(--color-line)',
    );
    expect(paint.clip).toContain('-1px -1px, calc(var(--fb-n) - 1px) -1px');
    // Bottom: the ring's column beside the face's corner, from the ring's notch down, and the ring's row under it.
    expect(paint.clip).toContain('-1px calc(100% - (var(--fb-n) - 1px))');
    expect(paint.clip).toContain('calc(var(--fb-n) - 1px) calc(100% + 1px)');
    expect(paint.layers.map((l) => l.color)).toEqual([
      'var(--color-dirt-deep)', 'var(--color-dirt-deep)',
      ...Array(4).fill('var(--color-line)'),
    ]);
  });

  it('refuses what it cannot draw exactly', () => {
    expect(() => notchPaint(parseShadows('0 2px 4px black'))).toThrow(/blur/);
    expect(() => notchPaint(parseShadows('0 4px 0 red, 0 8px 0 blue'))).toThrow(/outer/);
    expect(() => notchPaint(parseShadows('0 0 0 1px red, 0 4px 0 blue'))).toThrow(/outer/);
  });
});

describe('generateNotchFallback', () => {
  const css = `
@layer components {
  .key { border-radius: var(--radius-step); corner-shape: notch; box-shadow: 0 4px 0 var(--color-dirt); }
  .key:active { box-shadow: none; }
  .key:hover { background: var(--color-raised); }
  .key-ghost { box-shadow: none; background: transparent; }
  .key-big { border-radius: 6px; }
  .plain { color: red; }
  .glow { box-shadow: 0 2px 8px black; }
}
[data-glass] .key { box-shadow: inset 0 0 0 1px var(--color-line), 0 4px 0 var(--color-dirt); }
`;
  const out = generateNotchFallback(css);

  it('mirrors each rule in its own layer, behind @supports', () => {
    expect(out).toContain('@supports not (corner-shape: notch)');
    expect(out).toMatch(/@layer components \{\s*@supports not \(corner-shape: notch\) \{\s*\.key \{/);
    expect(out).toMatch(/\[data-glass\] \.key \{[^}]*--fb-box-shadow: 0 4px 0 var\(--color-dirt\)/);
  });

  it('squares a notched element and draws it from the fallback variables, over any rule', () => {
    const key = /\.key \{([^}]*)\}/.exec(out)![1]!;
    expect(key).toContain('border-radius: 0 !important');
    expect(key).toContain('--fb-n: var(--radius-step)');
    expect(key).toContain('box-shadow: var(--fb-box-shadow, none) !important');
    expect(key).toContain('background-image: var(--fb-img, none), var(--fb-own-image, none) !important');
    expect(key).toContain('clip-path: var(--fb-clip, polygon(evenodd');
  });

  // A modifier class names no notch of its own (`.key-ghost` goes with `.key`), so every rule sets the variables, and
  // only a notched element reads them.
  it('sets the variables from every rule, notched or not, and never the properties', () => {
    expect(out).toMatch(/\.key:active \{[^}]*--fb-box-shadow: none/);
    expect(out).toMatch(/\.key-ghost \{[^}]*--fb-box-shadow: none[^}]*--fb-own-image: none/);
    expect(out).toMatch(/\.key-big \{[^}]*--fb-n: 6px/);
    expect(out).toMatch(/\.key:hover \{[^}]*--fb-own-image: none/);
    expect(out).not.toMatch(/\.key-ghost \{[^}]*(^|\s)box-shadow:/);
    expect(out).not.toMatch(/background-color/);
  });

  it('leaves rules with nothing to mirror alone, and shadows it cannot draw on an element it cannot tell is notched', () => {
    expect(out).not.toContain('.plain');
    expect(out).not.toContain('.glow');
    expect(() => generateNotchFallback('.k { corner-shape: notch; box-shadow: 0 2px 8px black; }')).toThrow(/blur/);
    // A part of a notched element isn't the element.
    expect(() => generateNotchFallback('.k { corner-shape: notch; } .k::-webkit-slider-thumb { background: url(a.svg); }')).not.toThrow();
  });

  it('leaves the shadows of a rule marked manual to a hand-written fallback', () => {
    const manual = generateNotchFallback(`.plate { border-radius: 6px; corner-shape: notch; /* notch-fallback: manual */ box-shadow: 0 4px 0 red, 0 8px 0 blue; }`);
    expect(manual).toContain('--fb-n: 6px');
    expect(manual).not.toContain('--fb-box-shadow:');
  });

  it('notches a pseudo-element of its own', () => {
    const pseudo = generateNotchFallback('.tile::after { border-radius: 4px; corner-shape: notch; }');
    expect(pseudo).toMatch(/\.tile::after \{[^}]*border-radius: 0 !important/);
  });
});
