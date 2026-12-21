// Notched corners where `corner-shape: notch` is not painted (WebKitGTK, the Linux window).
//
// WebView2 cuts a square step out of each corner and every shadow follows that step. WebKitGTK parses nothing of it
// and rounds the corners instead. For every rule that styles a notched element this writes a twin, behind
// `@supports not (corner-shape: notch)`, in the same layer and at-rules, so the twins win and lose exactly where their
// originals do:
// - the corners are square (`border-radius: 0`) and a clip-path cuts each corner's notch out, and nothing else: an
//   evenodd polygon reaching far past the box, so outer shadows, the focus ring and menus are never cut;
// - inset shadows (rings, shades, bars) are painted as flat background strips that follow the notched edge, in the
//   shadows' own order, since a rectangular inset shadow would cross the cut;
// - outer shadows (steps, rings) stay as they are, the cut follows them, and where a step shows through a face's
//   bottom corners the face is painted in the step's colour.
// What it cannot draw exactly (blurred shadows, two outer shadows) it refuses, so nothing is quietly approximated.
//
// The output is committed next to each stylesheet (`app.css` -> `app.notch.css`); notchSheets.test.ts keeps it current.

import postcss, { type AtRule, type ChildNode, type Container, type Rule } from 'postcss';

export interface Shadow {
  inset: boolean;
  x: string;
  y: string;
  blur: string;
  spread: string;
  color: string;
}

/** One flat strip of a background: a solid colour at a size and position (from the border box). */
export interface Layer {
  color: string;
  size: string;
  position: string;
}

export interface NotchPaint {
  boxShadow: string;
  clip: string;
  layers: Layer[];
}

const N = 'var(--fb-n)';
/** How far the clip polygon reaches past the box: nothing drawn outside it is ever cut but the corners. */
const FAR = '9999px';

/** Splits on commas (or spaces) outside parentheses. */
function splitTop(value: string, separator: ',' | ' '): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth === 0 && (separator === ',' ? ch === ',' : /\s/.test(ch))) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const isLength = (token: string) => /^-?\d*\.?\d+(px|rem|em)?$/.test(token) || /^(calc|var|min|max)\(/.test(token);
const isZero = (value: string) => /^-?0(px|rem|em)?$/.test(value);

/** `var(--x)` is a length here only when no colour follows it: a shadow's colour comes last. */
export function parseShadows(value: string): Shadow[] {
  if (value.trim() === 'none') return [];
  return splitTop(value, ',').map((one) => {
    const tokens = splitTop(one, ' ');
    const inset = tokens[0] === 'inset' || tokens[tokens.length - 1] === 'inset';
    const rest = tokens.filter((t) => t !== 'inset');
    const lengths: string[] = [];
    const colour: string[] = [];
    for (const token of rest) {
      if (colour.length === 0 && lengths.length < 4 && isLength(token) && !(lengths.length >= 2 && /^var\(--color/.test(token))) lengths.push(token);
      else colour.push(token);
    }
    // A trailing var() among the lengths is the colour when the shadow would otherwise have none.
    if (colour.length === 0 && lengths.length > 2) colour.push(lengths.pop()!);
    const [x = '0', y = '0', blur = '0', spread = '0'] = lengths;
    return { inset, x, y, blur, spread, color: colour.join(' ') };
  });
}

const neg = (v: string) => (isZero(v) ? '0' : /^\d/.test(v) ? `-${v}` : `calc(-1 * ${v})`);
const plus = (a: string, b: string) => (isZero(b) ? a : `calc(${a} + ${b})`);
const minus = (a: string, b: string) => (isZero(b) ? a : `calc(${a} - ${b})`);

type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
const CORNERS: Corner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

/** A rectangle in a corner's own frame: `x` and `y` run inward from that corner's two edges. */
interface Local {
  x0: string;
  x1: string;
  y0: string;
  y1: string;
}

/** A strip in a corner's frame, as a background layer. */
function strip(corner: Corner, color: string, at: { x: string; y: string; w: string; h: string }): Layer {
  const [v, h] = corner.split('-') as ['top' | 'bottom', 'left' | 'right'];
  return { color, size: `${at.w} ${at.h}`, position: `${h} ${at.x} ${v} ${at.y}` };
}

/** A distance from the far edge (`100%`) inward: `-v` reads as `100% + v`. */
function fromEnd(v: string): string {
  if (isZero(v)) return '100%';
  const negated = /^-(\d.*)$/.exec(v) ?? /^calc\(-1 \* (.*)\)$/.exec(v);
  return negated ? `calc(100% + ${negated[1]})` : `calc(100% - ${v.replace(/^calc\((.*)\)$/, '($1)')})`;
}

/** A point of a corner's frame in the box's own coordinates. */
function point(corner: Corner, x: string, y: string): string {
  const [v, h] = corner.split('-');
  return `${h === 'left' ? x : fromEnd(x)} ${v === 'top' ? y : fromEnd(y)}`;
}

function clipWith(holes: { corner: Corner; rect: Local }[]): string {
  const start = `-${FAR} -${FAR}`;
  const outer = [start, `calc(100% + ${FAR}) -${FAR}`, `calc(100% + ${FAR}) calc(100% + ${FAR})`, `-${FAR} calc(100% + ${FAR})`, start];
  const cuts = holes.flatMap(({ corner, rect: r }) => [
    point(corner, r.x0, r.y0),
    point(corner, r.x1, r.y0),
    point(corner, r.x1, r.y1),
    point(corner, r.x0, r.y1),
    point(corner, r.x0, r.y0),
    start,
  ]);
  return `polygon(evenodd, ${[...outer, ...cuts].join(', ')})`;
}

/** Which cut corners are empty, so strips may run into them and be trimmed there: none under an outer ring (its step
 *  fills them), the top ones over a step (the step shows through the bottom ones), all of them otherwise. */
interface Reach {
  top: boolean;
  bottom: boolean;
}

/** The strips an inset shadow paints inside a notched box (see the file comment). WebKitGTK rounds each strip to the
 *  pixel on its own, so one ending at a fractional edge comes up short and a 1px piece set in from one can vanish:
 *  so where a cut corner is empty, strips run from the box's edge into it and are trimmed there. No two overlap
 *  outside the cut, since a ring may be translucent. */
function insetLayers(s: Shadow, reach: Reach): Layer[] {
  const c = s.color;
  if (!isZero(s.blur)) throw new Error(`can't notch a blurred inset shadow (blur ${s.blur})`);
  const reaches = (corner: Corner) => (corner.startsWith('top') ? reach.top : reach.bottom);
  // Down a side: from the top edge or the top notch, to the bottom edge or the bottom notch.
  const sideFrom = reach.top ? '0' : N;
  const sideLength = reach.top && reach.bottom ? '100%' : reach.top || reach.bottom ? `calc(100% - ${N})` : `calc(100% - 2 * ${N})`;
  const across = (edgeReaches: boolean) => (edgeReaches ? '100%' : `calc(100% - 2 * ${N})`);
  const acrossFrom = (edgeReaches: boolean) => (edgeReaches ? '0' : N);
  if (isZero(s.x) && isZero(s.y) && !isZero(s.spread)) {
    const w = s.spread;
    return [
      { color: c, size: `${across(reach.top)} ${w}`, position: `left ${acrossFrom(reach.top)} top 0` },
      { color: c, size: `${across(reach.bottom)} ${w}`, position: `left ${acrossFrom(reach.bottom)} bottom 0` },
      { color: c, size: `${w} ${sideLength}`, position: `left 0 top ${sideFrom}` },
      { color: c, size: `${w} ${sideLength}`, position: `right 0 top ${sideFrom}` },
      ...CORNERS.flatMap((corner) =>
        reaches(corner)
          ? [
              // The step down the notch, from the box's edge through the cut corner; then the step across, with the
              // step down's last row.
              strip(corner, c, { x: '0', y: w, w: plus(N, w), h: minus(N, w) }),
              strip(corner, c, { x: w, y: N, w: N, h: w }),
            ]
          : [strip(corner, c, { x: N, y: w, w, h: N }), strip(corner, c, { x: w, y: N, w: minus(N, w), h: w })],
      ),
    ];
  }
  if (isZero(s.x) && !isZero(s.y) && isZero(s.spread) && !s.y.startsWith('-')) {
    const h = s.y;
    return [
      { color: c, size: `${across(reach.top)} ${h}`, position: `left ${acrossFrom(reach.top)} top 0` },
      strip('top-left', c, { x: '0', y: N, w: N, h }),
      strip('top-right', c, { x: '0', y: N, w: N, h }),
    ];
  }
  if (isZero(s.y) && !isZero(s.x) && isZero(s.spread) && !s.x.startsWith('-')) {
    const w = s.x;
    const corner = (at: Corner) =>
      reaches(at) ? strip(at, c, { x: '0', y: '0', w: plus(N, w), h: N }) : strip(at, c, { x: N, y: '0', w, h: N });
    return [{ color: c, size: `${w} ${sideLength}`, position: `left 0 top ${sideFrom}` }, corner('top-left'), corner('bottom-left')];
  }
  throw new Error(`can't notch the inset shadow "${s.x} ${s.y} ${s.blur} ${s.spread}"`);
}

const SQUARE: Local = { x0: '0', x1: N, y0: '0', y1: N };

/** How a notched box with these shadows is drawn without `corner-shape` (see the file comment). */
export function notchPaint(shadows: Shadow[]): NotchPaint {
  const outer = shadows.filter((s) => !s.inset);
  const drawnOuter = shadows.filter((s) => !s.inset && !(isZero(s.y) && isZero(s.spread)));
  const ringed = drawnOuter.some((s) => isZero(s.y));
  const stepped = drawnOuter.some((s) => !isZero(s.y));
  const reach: Reach = { top: !ringed, bottom: !ringed && !stepped };
  const layers = shadows.filter((s) => s.inset).flatMap((s) => insetLayers(s, reach));
  for (const s of outer) if (!isZero(s.blur)) throw new Error(`can't notch a blurred shadow (blur ${s.blur})`);
  for (const s of outer) if (!isZero(s.x)) throw new Error(`can't notch a shadow offset sideways (${s.x})`);
  const boxShadow = outer.length
    ? outer.map((s) => [s.x, s.y, s.blur, ...(isZero(s.spread) ? [] : [s.spread]), s.color].join(' ')).join(', ')
    : 'none';
  const isStep = (s: Shadow) => !isZero(s.y) && !s.y.startsWith('-') && isZero(s.spread);
  const isRing = (s: Shadow) => isZero(s.y) && !isZero(s.spread) && !s.spread.startsWith('-');
  const square = (corner: Corner) => ({ corner, rect: SQUARE });
  // A shadow with no offset and no spread draws nothing (a pressed key's step, kept so the press animates).
  const drawn = outer.filter((s) => !(isZero(s.y) && isZero(s.spread)));
  if (drawn.length === 0) return { boxShadow, layers, clip: clipWith(CORNERS.map(square)) };
  const [first, second] = drawn as [Shadow, Shadow | undefined];
  const step = isStep(first) ? first : undefined;
  const ring = second ? (step && isRing(second) ? second : undefined) : isRing(first) ? first : undefined;
  if (drawn.length > 2 || (second && !(step && ring)) || (!step && !ring))
    throw new Error(`can't notch the outer shadows ${drawn.map((s) => `"${s.y} ${s.spread}"`).join(', ')}`);
  // A ring around the box. WebView2 notches it as deep as the box, from the ring's own edge: its cut is the ring's
  // width further out and as much shallower, and the ring steps in along the box's notch, through the box's cut
  // corner, where nothing else is drawn, so the step is painted there.
  const ringCut = (s: string): Local => ({ x0: neg(s), x1: minus(N, s), y0: neg(s), y1: minus(N, s) });
  // The ring's step fills the box's cut corner but for the ring's own, smaller cut: one square from the corner.
  const ringSteps = (r: Shadow) => CORNERS.map((corner) => strip(corner, r.color, { x: '0', y: '0', w: N, h: N }));
  if (!step) {
    const rect = ringCut(ring!.spread);
    return { boxShadow, layers: [...layers, ...ringSteps(ring!)], clip: clipWith(CORNERS.map((corner) => ({ corner, rect }))) };
  }
  // A step: the box's own notch moved down by it. Its bottom corners are cut where the step ends, and the face's
  // bottom corners show the step through.
  const y = step.y;
  const shown = `min(${N}, ${y})`;
  const face = (corner: Corner) => strip(corner, step.color, { x: '0', y: minus(N, shown), w: N, h: shown });
  if (!ring) {
    const bottom: Local = { x0: '0', x1: N, y0: minus(N, y), y1: neg(y) };
    const holes = [
      { corner: 'top-left' as Corner, rect: SQUARE },
      { corner: 'top-right' as Corner, rect: SQUARE },
      { corner: 'bottom-left' as Corner, rect: bottom },
      { corner: 'bottom-right' as Corner, rect: bottom },
    ];
    return { boxShadow, clip: clipWith(holes), layers: [...layers, face('bottom-left'), face('bottom-right')] };
  }
  // A step over a ring. At the bottom WebView2's step leaves the ring's own step showing below the box, which a step
  // drawn as one rectangle would cover; so it is drawn as two: narrowed by the notch at full depth, and full width only
  // as far as it reaches past the notch. The ring's column beside the face's corner and its row below it are cut.
  const s0 = ring.spread;
  const holes = [
    { corner: 'top-left' as Corner, rect: ringCut(s0) },
    { corner: 'top-right' as Corner, rect: ringCut(s0) },
  ];
  for (const corner of ['bottom-left', 'bottom-right'] as Corner[]) {
    holes.push(
      { corner, rect: { x0: neg(s0), x1: '0', y0: minus(N, s0), y1: neg(s0) } },
      { corner, rect: { x0: '0', x1: minus(N, s0), y0: '0', y1: neg(s0) } },
    );
  }
  const steps = [
    `0 calc(${y} + ${N}) 0 calc(-1 * ${N}) ${step.color}`,
    `0 max(0px, ${y} - ${N}) 0 ${step.color}`,
    `0 0 0 ${s0} ${ring.color}`,
  ].join(', ');
  return { boxShadow: steps, clip: clipWith(holes), layers: [...layers, face('bottom-left'), face('bottom-right'), ...ringSteps(ring)] };
}

const FB_PROPS = ['--fb-n', '--fb-box-shadow', '--fb-clip', '--fb-img', '--fb-size', '--fb-pos', '--fb-repeat', '--fb-origin', '--fb-bclip'];

/** The background lists every notched element draws with: its strips first, then its own image. */
const APPLY: [string, string][] = [
  ['background-image', 'var(--fb-img, none), var(--fb-own-image, none)'],
  ['background-size', 'var(--fb-size, auto), var(--fb-own-size, auto)'],
  ['background-position', 'var(--fb-pos, 0 0), var(--fb-own-position, 0% 0%)'],
  ['background-repeat', 'var(--fb-repeat, no-repeat), var(--fb-own-repeat, repeat)'],
  ['background-origin', 'var(--fb-origin, border-box), var(--fb-own-origin, padding-box)'],
  ['background-clip', 'var(--fb-bclip, border-box), var(--fb-own-clip, border-box)'],
];
const OWN = ['image', 'size', 'position', 'repeat', 'origin', 'clip'];
const OWN_INITIAL: Record<string, string> = {
  image: 'none',
  size: 'auto',
  position: '0% 0%',
  repeat: 'repeat',
  origin: 'padding-box',
  clip: 'border-box',
};

function paintDecls(paint: NotchPaint): [string, string][] {
  const { layers } = paint;
  const list = (f: (l: Layer) => string, none: string) => (layers.length ? layers.map(f).join(', ') : none);
  return [
    ['--fb-box-shadow', paint.boxShadow],
    ['--fb-clip', paint.clip],
    ['--fb-img', list((l) => `linear-gradient(${l.color}, ${l.color})`, 'none')],
    ['--fb-size', list((l) => l.size, 'auto')],
    ['--fb-pos', list((l) => l.position, '0 0')],
    ['--fb-repeat', list(() => 'no-repeat', 'no-repeat')],
    ['--fb-origin', list(() => 'border-box', 'border-box')],
    ['--fb-bclip', list(() => 'border-box', 'border-box')],
  ];
}

/** The selector's last compound, with what `:not()` excludes left out. */
function subject(selector: string): string {
  const compounds = splitTop(selector.replace(/\s*([>+~])\s*/g, ' '), ' ');
  return (compounds[compounds.length - 1] ?? '').replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '');
}

const classesOf = (compound: string) => [...compound.matchAll(/\.([\w-]+)/g)].map((m) => m[1]!);
const PSEUDO = /::?(before|after)\b/;

/** The classes every notched element carries, from all the stylesheets: one sheet may style another's keys. */
export function notchedClassesIn(css: string): Set<string> {
  return notchedClasses(postcss.parse(css));
}

function notchedClasses(root: postcss.Root): Set<string> {
  const notched = new Set<string>();
  root.walkDecls('corner-shape', (decl) => {
    if (decl.value.trim() !== 'notch' || decl.parent?.type !== 'rule') return;
    for (const sel of (decl.parent as Rule).selectors) {
      const sub = subject(sel);
      if (PSEUDO.test(sub)) continue;
      for (const c of classesOf(sub)) notched.add(c);
    }
  });
  return notched;
}

/** Whether a rule surely styles a notched element: then what it can't draw is an error, not something to skip. */
function surelyNotched(rule: Rule, notched: Set<string>): boolean {
  if (decl(rule, 'corner-shape') !== undefined) return true;
  return rule.selectors.some((sel) => {
    const sub = subject(sel);
    return !PSEUDO.test(sub) && !sub.includes('::') && classesOf(sub).some((c) => notched.has(c));
  });
}

function decl(rule: Rule, prop: string): string | undefined {
  let value: string | undefined;
  rule.each((node) => {
    if (node.type === 'decl' && node.prop === prop) value = node.value;
  });
  return value;
}

/** A rule's twin. A notched element's own rule squares it and draws it from the `--fb-*` variables, over any other
 *  rule (`!important`); every rule, notched or not, sets the variables its declarations mean, so they cascade exactly
 *  as the originals do. They don't inherit, and nothing but a notched element reads them. */
function twinDecls(rule: Rule, sure: boolean): [string, string][] {
  const out: [string, string][] = [];
  const radius = decl(rule, 'border-radius');
  const corner = decl(rule, 'corner-shape');
  const shadow = decl(rule, 'box-shadow');
  if (corner !== undefined) {
    out.push(
      ['border-radius', '0 !important'],
      ['clip-path', `var(--fb-clip, ${notchPaint([]).clip})`],
      ['box-shadow', 'var(--fb-box-shadow, none) !important'],
      ...APPLY.map(([p, v]): [string, string] => [p, `${v} !important`]),
    );
  }
  if (radius !== undefined) out.push(['--fb-n', radius]);
  // A rule whose shadows this can't draw says so, and its fallback is written by hand (`*.notch.manual.css`).
  let manual = false;
  rule.each((node) => {
    if (node.type === 'comment' && node.text.trim().startsWith('notch-fallback: manual')) manual = true;
  });
  if (shadow !== undefined && !manual) {
    try {
      out.push(...paintDecls(notchPaint(parseShadows(shadow))));
    } catch (error) {
      if (sure) throw new Error(`${rule.selector}: ${(error as Error).message}`, { cause: error });
    }
  }
  const background = decl(rule, 'background');
  if (background !== undefined) {
    if (/url\(|gradient\(/.test(background)) {
      if (sure) throw new Error(`${rule.selector}: write a notched element's background image in longhands`);
    } else out.push(...OWN.map((p): [string, string] => [`--fb-own-${p}`, OWN_INITIAL[p]!]));
  }
  for (const p of OWN) {
    const value = decl(rule, `background-${p}`);
    if (value !== undefined) out.push([`--fb-own-${p}`, value]);
  }
  // A later declaration of the same property wins, so each appears once, in its last place.
  const last = new Map(out.map(([p, v]) => [p, v]));
  return [...last.entries()];
}

const WRAPPERS = new Set(['layer', 'media', 'container', 'supports']);

function wrap(node: ChildNode, inner: string): string {
  let text = inner;
  let parent: Container | undefined = node.parent as Container | undefined;
  while (parent && parent.type === 'atrule') {
    const at = parent as AtRule;
    if (!WRAPPERS.has(at.name)) throw new Error(`can't mirror a rule inside @${at.name}`);
    text = `@${at.name} ${at.params} {\n${text}\n}`;
    parent = at.parent as Container | undefined;
  }
  return text;
}

/** The fallback stylesheet for one source stylesheet (empty when it styles no notched element). `alsoNotched` names
 *  the notched classes of the other stylesheets. */
export function generateNotchFallback(css: string, alsoNotched: Iterable<string> = []): string {
  const root = postcss.parse(css);
  const notched = new Set([...notchedClasses(root), ...alsoNotched]);
  const blocks: string[] = [];
  const errors: string[] = [];
  root.walkRules((rule) => {
    if (rule.parent?.type === 'rule') throw new Error(`can't mirror the nested rule ${rule.selector}`);
    if (rule.parent?.type === 'atrule' && (rule.parent as AtRule).name === 'keyframes') return;
    let decls: [string, string][];
    try {
      decls = twinDecls(rule, surelyNotched(rule, notched));
    } catch (error) {
      errors.push((error as Error).message);
      return;
    }
    if (decls.length === 0) return;
    const body = decls.map(([p, v]) => `    ${p}: ${v};`).join('\n');
    blocks.push(wrap(rule, `@supports not (corner-shape: notch) {\n  ${rule.selectors.join(',\n  ')} {\n${body}\n  }\n}`));
  });
  if (errors.length) throw new Error(errors.join('\n'));
  let notches = notched.size > 0;
  root.walkDecls('corner-shape', () => {
    notches = true;
  });
  if (blocks.length === 0 || !notches) return '';
  const head = [
    '/* Generated by notchFallback.ts from the stylesheet beside it: do not edit. Run',
    '   `UPDATE_NOTCH=1 pnpm --filter ui test notchSheets` after changing that stylesheet. */',
    ...FB_PROPS.concat(OWN.map((p) => `--fb-own-${p}`)).map((p) => `@property ${p} {\n  syntax: '*';\n  inherits: false;\n}`),
  ];
  return [...head, ...blocks].join('\n') + '\n';
}
