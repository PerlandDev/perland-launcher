import postcss from 'postcss';
import { expect, it } from 'vitest';
import { componentSources, sourceSheets } from './sheets';

// The Skins stylesheets load with the skin studio, a few seconds after launch or when Skins opens. A class only they
// define, used anywhere else, styles that place only once they have loaded: Change image's Background tabs grew and
// shrank that way when `.seg-sm` lived in skins.css. Such a class belongs in app.css.
const LAZY = ['features/skins/skins.css', 'features/skins/catalog.css'];

function classes(css: string): Set<string> {
  const found = new Set<string>();
  postcss.parse(css).walkRules((rule) => {
    for (const m of rule.selector.matchAll(/\.([\w-]+)/g)) found.add(m[1]!);
  });
  return found;
}

it('uses the Skins stylesheets only in Skins', () => {
  const sheets = sourceSheets();
  const always = classes(sheets['styles/app.css']!);
  const lazyOnly = new Set(LAZY.flatMap((path) => [...classes(sheets[path]!)]).filter((c) => !always.has(c)));
  const bad = Object.entries(componentSources())
    .filter(([file]) => !file.startsWith('features/skins/'))
    .flatMap(([file, source]) =>
      [...source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)]
        .flatMap((m) => (m[1] ?? m[2]!).split(/\s+/))
        .filter((c) => lazyOnly.has(c))
        .map((c) => `${file}: ${c}`),
    );
  expect(bad).toEqual([]);
});
