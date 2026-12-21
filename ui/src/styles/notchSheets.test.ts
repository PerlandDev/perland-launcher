import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateNotchFallback, notchedClassesIn } from './notchFallback';
import { SRC, sourceSheets } from './sheets';

// Every stylesheet that styles a notched element has its WebKitGTK fallback beside it (`x.css` -> `x.notch.css`), generated.
// After changing a stylesheet: `UPDATE_NOTCH=1 pnpm --filter ui test notchSheets`.
const SOURCES = sourceSheets();
const UPDATE = process.env.UPDATE_NOTCH === '1';

const NOTCHED = Object.values(SOURCES).flatMap((css) => [...notchedClassesIn(css)]);

describe('notch fallbacks', () => {
  for (const [path, css] of Object.entries(SOURCES)) {
    const expected = generateNotchFallback(css, NOTCHED);
    if (expected === '') continue;
    const target = path.replace(/\.css$/, '.notch.css');
    it(`${path} has its fallback, current`, () => {
      const file = join(SRC, target);
      if (UPDATE) writeFileSync(file, expected);
      expect(readFileSync(file, 'utf8')).toBe(expected);
    });
  }
});
