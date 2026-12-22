import postcss, { type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';
import { sourceSheets } from './sheets';

// WebKitGTK draws GTK's own scrollbar (an outline floating over the content) wherever `scrollbar-width` or
// `scrollbar-color` is set, and draws the launcher's (`::-webkit-scrollbar`, like WebView2's: a 10px channel with a
// filled thumb) only where both are `auto`. So every rule that thins a scrollbar has a twin that sets it back, behind
// the same `@supports not (corner-shape: notch)` that singles WebKitGTK out.
const SHEETS = sourceSheets();

const FALLBACK = 'not (corner-shape: notch)';

function insideFallback(rule: Rule): boolean {
  for (let node = rule.parent; node; node = node.parent as typeof node) {
    if (node.type === 'atrule' && (node as postcss.AtRule).name === 'supports' && (node as postcss.AtRule).params === FALLBACK) return true;
  }
  return false;
}

const sets = (rule: Rule, prop: string, value: string) =>
  rule.nodes.some((n) => n.type === 'decl' && n.prop === prop && n.value === value);

describe('scrollbars', () => {
  it('are set back to auto for WebKitGTK wherever a rule thins them', () => {
    const missing = Object.entries(SHEETS).flatMap(([file, css]) => {
      const thin: Rule[] = [];
      const reset = new Set<string>();
      postcss.parse(css).walkRules((rule) => {
        if (insideFallback(rule)) {
          if (sets(rule, 'scrollbar-width', 'auto')) reset.add(rule.selector);
        } else if (sets(rule, 'scrollbar-width', 'thin')) thin.push(rule);
      });
      return thin.filter((rule) => !reset.has(rule.selector)).map((rule) => `${file} ${rule.selector}`);
    });
    expect(missing).toEqual([]);
  });

  it('are drawn by the launcher in WebKitGTK', () => {
    const css = SHEETS['styles/app.css']!;
    expect(css).toMatch(/@supports not \(corner-shape: notch\) \{[\s\S]*::-webkit-scrollbar \{/);
  });
});
