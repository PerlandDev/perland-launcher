// The season's own pixel art, drawn for the launcher. Each letter is a colour of the sprite's palette; '.' is empty.

export type Palette = Record<string, string>;
export type Sprite = { rows: string[]; palette: Palette };

const DEER: Palette = { a: '#d8b483', b: '#9a6238', d: '#5f3a20', w: '#f1e4cf', n: '#ff4d52', e: '#1a1020', r: '#d8343c', g: '#ffd76e' };
const DEER_BODY = [
  '..a.a..a.a........',
  '..a.a..a.a........',
  '...aa..aa.........',
  '....a..a..........',
  '....bbbb..........',
  '..bbbebbb.........',
  '.nbbbbbbb.........',
  '..wwbbbbbb......ww',
  '......bbrbbbbbbbbw',
  '......bbrbbbbbbbb.',
  '......wbgbbbbbbbb.',
  '.......wwbbbbbbbb.',
];
/** A reindeer at a gallop, facing left: legs out, legs gathered. */
export const REINDEER: Sprite[] = [
  { rows: [...DEER_BODY, '.....dd.......ddd.', '...dd..........dd.', '..d..............d'], palette: DEER },
  { rows: [...DEER_BODY, '.......dd....dd...', '........dd..dd....', '.........d..d.....'], palette: DEER },
];

export const SLEIGH: Sprite = {
  rows: [
    '.........RRR..............',
    '........RRRRR....kkkk.....',
    '.......wRRRRR...kkkkkk....',
    '........wwwwww..kKkkKkk...',
    '........ffeff...kkkkkkk...',
    '.......wwwffw...kkkkkkk...',
    '.......wwwwwRR..kKkkKkk...',
    'gg......wwwRRRR.kkkkkkk.gg',
    '.sg....ffRRRRRRRkkkkkkkgss',
    '.ssg..gggggggggggggggggss.',
    '.sssssssssssssssssssssss..',
    '..ssssssssssssssssssssss..',
    '...ssSSssSSssSSssSSssSs...',
    '....SSSSSSSSSSSSSSSSSS....',
    '......g...........g.......',
    'g.....g...........g.......',
    'g.gggggggggggggggggggg....',
    '.gg.......................',
  ],
  palette: { R: '#e23a42', w: '#f6f1e7', f: '#f0b98d', e: '#1a1020', k: '#8d6a45', K: '#6d4f31', g: '#ffd76e', s: '#c22a35', S: '#8c1c2b' },
};

/** A witch on her broom, facing left. */
export const WITCH: Sprite = {
  rows: [
    '...........kkk............',
    '..........kkk.............',
    '.........kkkk.............',
    '........kkkkkk............',
    '........oooooo............',
    '.....kkkkkkkkkkkk.........',
    '.......fffffhhh...........',
    '......ffeffhhhhh..........',
    '.....fffffhhhhhhh.........',
    '.......fffvvhhh.VV........',
    '......vvvvvvvVVVVVVV......',
    '.....fvvvvvvvvVVVVVVy.yy..',
    'bbbbffbbbbbvvvvvvbbbyyyyyy',
    '..........vvvvvv...yyyyyyy',
    '.........vvvv.......yyyyy.',
    '........kkk...........y...',
    '.......kkk................',
  ],
  palette: { k: '#2c1b40', o: '#ff8a3d', f: '#a9cf6a', e: '#1a1020', h: '#e06a2c', v: '#8451c2', V: '#5a3390', b: '#a8743f', y: '#e8b65a' },
};

const BAT_P: Palette = { b: '#2c1b40', m: '#553479', e: '#ffb347' };
const NO = '.................';
/** A bat's wing beat: up, level, down. */
export const BAT: Sprite[] = [
  { rows: ['m...............m', 'mm.............mm', 'mmm...b...b...mmm', 'mmmm..bbbbb..mmmm', '.mmmmmbebebmmmmm.', '..mmmmbbbbbmmmm..', '...m.mbbbbbm.m...', '.......bbb.......', NO], palette: BAT_P },
  { rows: [NO, NO, '......b...b......', '..mmm.bbbbb.mmm..', 'mmmmmmbebebmmmmmm', 'mmmmmmbbbbbmmmmmm', 'm.mm.mbbbbbm.mm.m', 'm..m...bbb...m..m', NO], palette: BAT_P },
  { rows: [NO, NO, '......b...b......', '......bbbbb......', '...mmmbebebmmm...', '..mmmmbbbbbmmmm..', '.mmmmmbbbbbmmmmm.', '.mm.mm.bbb.mm.mm.', '.m...m.....m...m.'], palette: BAT_P },
];

const GHOST_P: Palette = { w: '#f4f0ff', s: '#b9aedd', k: '#2c1b40', p: '#f3a9c4' };
const GHOST_BODY = [
  '....wwwwww....',
  '...wwwwwwww...',
  '..wwwwwwwwws..',
  '..wwkkwwkkws..',
  '..wwkkwwkkws..',
  '..wwkkwwkkws..',
  '.wwpwwwwwwpws.',
  'wwwwwwkkwwwwss',
  'w.wwwwkkwwws.s',
  '..wwwwwwwwws..',
  '..wwwwwwwwws..',
  '..wwwwwwwwss..',
  '..wwwwwwwsss..',
];
export const GHOST: Sprite[] = [
  { rows: [...GHOST_BODY, '..wws.wws.ss..', '...w...w...s..'], palette: GHOST_P },
  { rows: [...GHOST_BODY, '..w.wws.wsss..', '.....w...s....'], palette: GHOST_P },
];

const PUMPKIN_ROWS = ['....g....', '..oogoo..', '.oOoOoOo.', 'ooyoOoyoo', 'oyyoOoyyo', 'oOoooooOo', 'ooyyyyyoo', '.ooooooo.'];
/** A jack-o'-lantern: lit, guttering, out. */
export const PUMPKIN: Sprite[] = ['#ffe58a', '#ffb347', '#6a2a12'].map((y) => ({ rows: PUMPKIN_ROWS, palette: { g: '#6f9a3c', o: '#f27a24', O: '#c9571a', y } }));

export const BOW: Sprite = {
  rows: ['rr...rr', 'rRr.rRr', 'rrrgrrr', 'rRrgrRr', 'rr.r.rr', '..r.r..', '.rr.rr.'],
  palette: { r: '#e23a42', R: '#a01f2f', g: '#ffd76e' },
};

/** Falling leaves, four turns each. */
const LEAF = [
  ['..a.a.', '.aaaa.', 'aabaaa', '.abaa.', '.baa..', 'b.....'],
  ['......', '.aaa..', 'aaaaaa', '.bbbab', '..aa..', '......'],
  ['a.a...', '.aaaa.', 'aaabaa', '.aaba.', '..aab.', '.....b'],
  ['......', '..aaa.', 'aaaaaa', 'babbb.', '..aa..', '......'],
];
export const LEAVES: Sprite[][] = [['#f08a34', '#b4501c'], ['#d9582b', '#8f2f1c'], ['#e8b04a', '#a8702a'], ['#9a63d6', '#5a3390']].map(([a, b]) => LEAF.map((rows) => ({ rows, palette: { a: a!, b: b! } })));

/** The snow nearest the window: two real flakes. */
export const flakesOf = (snow: string, shade = '#bcd6f2'): Sprite[] => [
  { rows: ['...a...', '.a.a.a.', '..aba..', 'aabbbaa', '..aba..', '.a.a.a.', '...a...'], palette: { a: snow, b: shade } },
  { rows: ['..a..', '.aba.', 'abaca', '.aba.', '..a..'], palette: { a: snow, b: shade, c: snow } },
];

const baked = new WeakMap<Sprite, Map<string, HTMLCanvasElement>>();

/** The sprite drawn once, `px` CSS pixels to a pixel, with a one-pixel rim round it (or none). It is opaque, so a
 *  figure drawn see-through stays one even sheet. */
export function bake(sprite: Sprite, px: number, rim: string | null): HTMLCanvasElement {
  const known = baked.get(sprite) ?? new Map<string, HTMLCanvasElement>();
  baked.set(sprite, known);
  const key = `${px} ${rim}`;
  const before = known.get(key);
  if (before) return before;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(...sprite.rows.map((r) => r.length)) * px + 2;
  canvas.height = sprite.rows.length * px + 2;
  const ctx = canvas.getContext('2d');
  const each = (draw: (x: number, y: number, colour: string) => void) =>
    sprite.rows.forEach((row, y) => [...row].forEach((letter, x) => {
      const colour = sprite.palette[letter];
      if (colour) draw(x * px, y * px, colour);
    }));
  if (ctx) {
    if (rim) {
      ctx.fillStyle = rim;
      each((x, y) => ctx.fillRect(x, y, px + 2, px + 2));
    }
    each((x, y, colour) => {
      ctx.fillStyle = colour;
      ctx.fillRect(x + 1, y + 1, px, px);
    });
  }
  known.set(key, canvas);
  return canvas;
}
