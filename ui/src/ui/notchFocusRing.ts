// The focus ring around a notched key in WebKitGTK (the Linux window).
//
// WebView2 draws a focus outline along the notch: a step at each corner, as deep as the notch. WebKitGTK draws the
// fallback's squared box (styles/notchFallback.ts) with a square outline, and an outline can't be cut into steps
// without cutting what lies beside it. So while a notched element shows its outline, a box the size of that outline is
// laid over it and drawn as its ring (`.fb-focus-ring` in app.css: the notched ring the fallback draws, `--ring-r` deep,
// `--ring-w` wide, in the outline's colour), and the element's own outline turns transparent (`data-fb-ring`). Its
// width, offset and colour stay the stylesheet's, so the ring is the one WebView2 draws, to the pixel; what takes the
// focus and how never changes. Nothing of this runs where `corner-shape` is drawn.

const MARK = 'data-fb-ring';

interface Shown {
  host: Element;
  color: string;
}

/** The element whose outline is showing for the focus: the focused one, or a wrapper that outlines itself when what
 *  is inside it takes the focus (`:focus-within`, `:has(:focus-visible)`), when it is notched. */
function outlined(doc: Document): Element | null {
  const view = doc.defaultView!;
  for (let el = doc.activeElement; el && el !== doc.body && el !== doc.documentElement; el = el.parentElement) {
    const style = view.getComputedStyle(el);
    if (style.outlineStyle !== 'solid' || !(parseFloat(style.outlineWidth) > 0)) continue;
    // Notched in the fallback: its own rule set the notch clip (`polygon(evenodd, …)`).
    if (!style.clipPath.includes('evenodd')) return null;
    return el;
  }
  return null;
}

export function createNotchFocusRing(doc: Document) {
  const view = doc.defaultView!;
  const ring = doc.createElement('div');
  ring.className = 'fb-focus-ring';
  ring.setAttribute('aria-hidden', 'true');
  let shown: Shown | null = null;

  function hide() {
    shown?.host.removeAttribute(MARK);
    shown = null;
    ring.remove();
  }

  /** Lays the ring over whatever shows its outline now, or takes it away. */
  function update() {
    const host = outlined(doc);
    if (!host) return hide();
    if (shown?.host !== host) {
      hide();
      // The colour is read before the outline turns transparent.
      shown = { host, color: view.getComputedStyle(host).outlineColor };
      host.setAttribute(MARK, '');
    }
    const style = view.getComputedStyle(host);
    const width = parseFloat(style.outlineWidth);
    const out = parseFloat(style.outlineOffset) + width;
    // Inside a dialog or a popover the ring goes in it, since the top layer sits above the page.
    const container = host.closest('dialog[open], [popover]') ?? doc.body;
    if (ring.parentElement !== container) container.append(ring);
    const box = host.getBoundingClientRect();
    const origin = container === doc.body ? { left: 0, top: 0 } : container.getBoundingClientRect();
    const left = box.left - origin.left - container.clientLeft + (container === doc.body ? 0 : container.scrollLeft) - out;
    const top = box.top - origin.top - container.clientTop + (container === doc.body ? 0 : container.scrollTop) - out;
    ring.style.position = container === doc.body ? 'fixed' : 'absolute';
    ring.style.left = `${left}px`;
    ring.style.top = `${top}px`;
    ring.style.width = `${box.width + 2 * out}px`;
    ring.style.height = `${box.height + 2 * out}px`;
    ring.style.setProperty('--ring-r', style.getPropertyValue('--fb-n').trim() || '0px');
    ring.style.setProperty('--ring-w', `${width}px`);
    ring.style.setProperty('--ring-c', shown!.color);
  }

  return { update, dispose: hide };
}

/** Keeps the ring on the focused key: every frame while one shows (keys move when pressed, screens scroll), and on
 *  every focus change. */
export function installNotchFocusRing(doc: Document = document): () => void {
  if (CSS.supports('corner-shape', 'notch')) return () => {};
  const ring = createNotchFocusRing(doc);
  const view = doc.defaultView!;
  let frame = 0;
  const loop = () => {
    ring.update();
    frame = doc.querySelector('.fb-focus-ring') ? view.requestAnimationFrame(loop) : 0;
  };
  const wake = () => {
    if (!frame) frame = view.requestAnimationFrame(loop);
  };
  const events = ['focusin', 'focusout', 'keydown', 'pointerdown'] as const;
  for (const event of events) doc.addEventListener(event, wake, true);
  return () => {
    for (const event of events) doc.removeEventListener(event, wake, true);
    if (frame) view.cancelAnimationFrame(frame);
    ring.dispose();
  };
}
