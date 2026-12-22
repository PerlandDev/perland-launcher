import postcss, { type AtRule, type Rule } from 'postcss';
import { expect, it } from 'vitest';
import { sourceSheets } from './sheets';

// WebKitGTK clips Glass's picture to the window before it blurs it, where it is clipped by `overflow`, so the blur
// darkens towards the window's edges; WebView2 blurs the whole picture. Clipped by a clip-path instead, WebKitGTK blurs
// it whole too (measured: the edge pixels match WebView2's).
it('clips the Glass picture without overflow in WebKitGTK, so its edges blur as in WebView2', () => {
  const rules: Rule[] = [];
  postcss.parse(sourceSheets()['styles/app.css']!).walkRules('.glass-backdrop', (rule) => {
    const parent = rule.parent as AtRule | undefined;
    if (parent?.type === 'atrule' && parent.name === 'supports' && parent.params === 'not (corner-shape: notch)') rules.push(rule);
  });
  const decls = Object.fromEntries(rules.flatMap((r) => r.nodes.flatMap((n) => (n.type === 'decl' ? [[n.prop, n.value]] : []))));
  expect(decls).toMatchObject({ overflow: 'visible', 'clip-path': 'inset(0)' });
});
