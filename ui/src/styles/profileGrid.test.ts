import { expect, it } from 'vitest';
import css from './app.css?raw';

const rule = (selector: string) => new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

// The Profile's cards end square: the skin as tall as Finish setting up, Accounts as tall as Medals (one 2×2 grid).
it("lines the Profile's cards up in rows, so neither column ends lower", () => {
  expect(rule('.profile-col')).toMatch(/display:\s*contents/);
  expect(rule('.profile-grid')).toMatch(/align-items:\s*stretch/);
  expect(rule('.profile-grid')).toMatch(/grid-template-rows/);
  // A stretched card keeps its rows at the top instead of spreading them out.
  expect(rule('.profile-card')).toMatch(/align-content:\s*start/);
  // Nothing left to set up: Medals takes both rows on its side.
  expect(css).toMatch(/\.profile-grid:has\(\.profile-setup:empty\) \.profile-medals-card\s*\{\s*grid-row:\s*1 \/ span 2;/);
  // Its content never sizes the row: it fills what the other column sets (MedalsOverview shows more while there is room).
  expect(css).toMatch(/\.profile-grid \.profile-medals-card\s*\{\s*contain:\s*size;/);
});
