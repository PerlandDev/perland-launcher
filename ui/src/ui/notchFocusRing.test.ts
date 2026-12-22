import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createNotchFocusRing } from './notchFocusRing';

const NOTCH_CLIP = 'polygon(evenodd, -9999px -9999px, 0 0)';

/** A focusable key as the WebKitGTK fallback leaves it: squared, cut by the notch clip, with its focus outline. */
function key(rect: { x: number; y: number; w: number; h: number }, outline = { width: '2px', offset: '3px' }) {
  const el = document.createElement('button');
  el.style.setProperty('clip-path', NOTCH_CLIP);
  el.style.setProperty('--fb-n', '4px');
  // Longhands: jsdom doesn't expand the shorthand.
  el.style.outlineStyle = 'solid';
  el.style.outlineWidth = outline.width;
  el.style.outlineColor = 'rgb(255, 194, 51)';
  el.style.outlineOffset = outline.offset;
  el.getBoundingClientRect = () => ({ x: rect.x, y: rect.y, left: rect.x, top: rect.y, width: rect.w, height: rect.h, right: rect.x + rect.w, bottom: rect.y + rect.h, toJSON: () => ({}) });
  document.body.append(el);
  return el;
}

describe('the notched focus ring', () => {
  let ring: ReturnType<typeof createNotchFocusRing>;
  beforeEach(() => {
    ring = createNotchFocusRing(document);
  });
  afterEach(() => {
    ring.dispose();
    document.body.innerHTML = '';
  });

  it('draws the focused key’s ring as a notched box around it, and hides the square one', () => {
    const el = key({ x: 100, y: 50, w: 120, h: 40 });
    el.focus();
    ring.update();
    const drawn = document.querySelector<HTMLElement>('.fb-focus-ring')!;
    expect(drawn).not.toBeNull();
    expect(drawn.getAttribute('aria-hidden')).toBe('true');
    // The outline's outer edge: 3px out, 2px wide.
    expect([drawn.style.left, drawn.style.top, drawn.style.width, drawn.style.height]).toEqual(['95px', '45px', '130px', '50px']);
    expect(drawn.style.getPropertyValue('--ring-r')).toBe('4px');
    expect(drawn.style.getPropertyValue('--ring-w')).toBe('2px');
    expect(drawn.style.getPropertyValue('--ring-c')).toBe('rgb(255, 194, 51)');
    expect(el.hasAttribute('data-fb-ring')).toBe(true);
  });

  it('follows the offset each ring is given', () => {
    const el = key({ x: 10, y: 10, w: 50, h: 20 }, { width: '2px', offset: '2px' });
    el.focus();
    ring.update();
    const drawn = document.querySelector<HTMLElement>('.fb-focus-ring')!;
    expect([drawn.style.left, drawn.style.width]).toEqual(['6px', '58px']);
  });

  it('rings the notched wrapper that outlines itself when what is inside takes the focus', () => {
    const field = key({ x: 0, y: 0, w: 200, h: 48 });
    const input = document.createElement('input');
    field.append(input);
    input.focus();
    ring.update();
    expect(field.hasAttribute('data-fb-ring')).toBe(true);
  });

  it('draws nothing for a focus with no outline, or around a key without a notch', () => {
    const el = key({ x: 0, y: 0, w: 10, h: 10 });
    el.style.outlineStyle = 'none';
    el.focus();
    ring.update();
    expect(document.querySelector('.fb-focus-ring')).toBeNull();
    const round = key({ x: 0, y: 0, w: 10, h: 10 });
    round.style.removeProperty('clip-path');
    round.focus();
    ring.update();
    expect(document.querySelector('.fb-focus-ring')).toBeNull();
  });

  it('takes the ring away, and gives the key its outline back, when the focus leaves', () => {
    const el = key({ x: 0, y: 0, w: 10, h: 10 });
    el.focus();
    ring.update();
    el.blur();
    ring.update();
    expect(document.querySelector('.fb-focus-ring')).toBeNull();
    expect(el.hasAttribute('data-fb-ring')).toBe(false);
  });

  it('draws over an open dialog from inside it, since a dialog sits above the page', () => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    const el = key({ x: 0, y: 0, w: 10, h: 10 });
    dialog.append(el);
    el.focus();
    ring.update();
    expect(document.querySelector('.fb-focus-ring')!.parentElement).toBe(dialog);
  });
});
