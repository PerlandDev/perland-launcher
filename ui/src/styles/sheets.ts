// The UI's stylesheets as text, read from disk, for the tests that check every one of them. (Vitest hands most
// stylesheets to tests as empty strings, see `test.css` in vite.config.ts, so `?raw` imports won't do.)
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/** `ui/src`: the tests run from `ui` (jsdom gives modules no file URL to start from). */
export const SRC = resolve(process.cwd(), 'src');

/** A path from `ui/src`, with `/` between its parts on every system (Windows' own is `\\`). */
const fromSrc = (path: string) => relative(SRC, path).replaceAll('\\', '/');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

/** Every source stylesheet under `ui/src` (not the generated notch fallbacks), by its path from there. */
export function sourceSheets(): Record<string, string> {
  return Object.fromEntries(
    walk(SRC)
      .filter((path) => path.endsWith('.css') && !/\.notch(\.manual)?\.css$/.test(path))
      .sort()
      .map((path) => [fromSrc(path), readFileSync(path, 'utf8')]),
  );
}

/** Every component source (not tests), by its path from `ui/src`. */
export function componentSources(): Record<string, string> {
  return Object.fromEntries(
    walk(SRC)
      .filter((path) => path.endsWith('.tsx') && !path.endsWith('.test.tsx'))
      .sort()
      .map((path) => [fromSrc(path), readFileSync(path, 'utf8')]),
  );
}
