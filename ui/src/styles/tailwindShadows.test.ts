import { expect, it } from 'vitest';
import { notchedClassesIn } from './notchFallback';
import { componentSources, sourceSheets } from './sheets';

// WebKitGTK's notched corners are drawn from the stylesheets (notchFallback.ts reads every box-shadow there), so a
// shadow on a notched element written as a Tailwind class would go undrawn in the Linux window: it belongs in a rule.
it('puts no Tailwind shadow on a notched element', () => {
  const notched = new Set(Object.values(sourceSheets()).flatMap((css) => [...notchedClassesIn(css)]));
  const bad = Object.entries(componentSources()).flatMap(([file, source]) =>
    [...source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)]
      .map((m) => (m[1] ?? m[2]!).split(/\s+/))
      .filter((classes) => classes.some((c) => /^shadow(-|$)/.test(c)) && classes.some((c) => notched.has(c)))
      .map((classes) => `${file}: ${classes.join(' ')}`),
  );
  expect(bad).toEqual([]);
});
