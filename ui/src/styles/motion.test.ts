import { expect, it } from 'vitest';
import { sourceSheets } from './sheets';

const sheets = sourceSheets();
const sheet = (path: string) => sheets[path] ?? '';
const app = sheet('styles/app.css');
const skins = sheet('features/skins/skins.css');
const catalog = sheet('features/skins/catalog.css');

// How much the launcher moves is its own setting (Settings → Performance → Animations), not the system's: many players
// turn Windows' animations off for speed, and the launcher lost every animation with them (2026-12-22).
it("never follows the system's reduced-motion setting", () => {
  // Every stylesheet the UI ships, not only these three.
  for (const [path, css] of Object.entries(sheets)) expect(css, path).not.toMatch(/prefers-reduced-motion/);
});

it('snaps every animation once the player turns them off', () => {
  expect(app).toMatch(/:root\[data-motion='reduced'\] \*,[\s\S]*?animation-duration:\s*0\.01ms !important;/);
  expect(app).toMatch(/:root\[data-motion='reduced'\] \.meter\[data-scan\]::after\s*\{\s*display:\s*none;/);
  expect(skins).toMatch(/:root\[data-motion='reduced'\] \.piece-tile/);
  expect(catalog).toMatch(/:root\[data-motion='reduced'\] \.look-tile/);
});
