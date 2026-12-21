import { describe, expect, it } from 'vitest';

/** Every stylesheet the UI ships, by its path. */
const SHEETS = import.meta.glob<string>('../**/*.css', { query: '?raw', import: 'default', eager: true });
/** Every component, for the line heights set with Tailwind classes. */
const COMPONENTS = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true });

// WebKitGTK (the Linux window) lays every line out at a whole pixel, rounding its line height down; WebView2 keeps the
// fraction. So 15px text at 1.5 is 22px on Linux and 22.5px on Windows, and every screen drifts half a pixel per line.
// Every line height is therefore a whole pixel on both: a length in whole pixels, or a ratio rounded down to one.

/** Each declaration block in the stylesheet with its selector, comments stripped. */
function rules(source: string): { selector: string; body: string }[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...text.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), body: m[2]! }));
}

function declarations(body: string, property: string): string[] {
  return [...body.matchAll(new RegExp(`(?:^|;|\\s)${property}\\s*:\\s*([^;]+)`, 'g'))].map((m) => m[1]!.trim());
}

/** A whole number of pixels at the default 16px root: `20px`, `1.375rem` (22px). */
function wholePixels(value: string): boolean {
  const px = /^(\d+(?:\.\d+)?)px$/.exec(value);
  if (px) return Number.isInteger(Number(px[1]));
  const rem = /^(\d+(?:\.\d+)?)rem$/.exec(value);
  if (rem) return Number.isInteger(Number(rem[1]) * 16);
  return false;
}

const ROUNDED_RATIO = /^round\(down,\s*calc\(var\(--lh\) \* 1em\),\s*1px\)$/;

export function lineHeightOk(value: string): boolean {
  return value === 'inherit' || value === '0' || wholePixels(value) || ROUNDED_RATIO.test(value);
}

describe('line heights', () => {
  it('accepts whole pixels and ratios rounded down to a pixel, and nothing else', () => {
    expect(['20px', '1.375rem', 'round(down, calc(var(--lh) * 1em), 1px)', 'inherit'].every(lineHeightOk)).toBe(true);
    expect(['1.5', '1', '22.5px', '1.40625rem', 'normal', 'round(down, 1.5em, 1px)'].some(lineHeightOk)).toBe(false);
  });

  it('reads every stylesheet', () => {
    expect(Object.keys(SHEETS)).toContain('./app.css');
    expect(Object.keys(SHEETS).length).toBeGreaterThan(1);
  });

  it('are whole pixels everywhere', () => {
    const bad = Object.entries(SHEETS).flatMap(([file, css]) =>
      rules(css).flatMap(({ selector, body }) =>
        declarations(body, 'line-height')
          .filter((value) => !lineHeightOk(value))
          .map((value) => `${file} ${selector}: ${value}`),
      ),
    );
    expect(bad).toEqual([]);
  });

  // An element that changes its font size and not its line height would inherit its parent's pixels, not its ratio.
  it('come with every font size', () => {
    const bad = Object.entries(SHEETS).flatMap(([file, css]) =>
      rules(css)
        .filter(({ body }) => declarations(body, 'font-size').length > 0 && declarations(body, 'line-height').length === 0)
        .map(({ selector }) => `${file} ${selector}`),
    );
    expect(bad).toEqual([]);
  });

  // Tailwind's ratio leadings (tight is 1.25) land between pixels at most sizes: a class names whole pixels, `none`
  // (the font size itself) or a ratio rounded down.
  it('are whole pixels in Tailwind classes', () => {
    const allowed = /^leading-(none|\d+|\[\d+px\]|\[round\(down,[\d.]+em,1px\)\])$/;
    const bad = Object.entries(COMPONENTS).flatMap(([file, source]) =>
      [...source.matchAll(/(?<![\w-])leading-[^\s"'`}]+/g)].map((m) => m[0]).filter((c) => !allowed.test(c)).map((c) => `${file} ${c}`),
    );
    expect(bad).toEqual([]);
  });
});
