import { useEffect, useRef, useState, type ComponentType, type SVGProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Bulletlist, Download, InfoBox, Megaphone, MemoryStick, Package, Server, SettingsCog, Shield, Terminal, WindowFrame } from '../../ui/Icon';
import { reveal } from './reveal';

export interface Jump {
  key: string;
  label: string;
  /** Where the link lands, as a selector: a section's heading, or the control it is about. */
  target: string;
  block?: ScrollLogicalPosition;
}

/** Each part's glyph, by its key, in Settings and Instance settings alike. */
const GLYPH: Record<string, ComponentType<SVGProps<SVGSVGElement>>> = {
  general: SettingsCog,
  performance: MemoryStick,
  updates: Download,
  help: Megaphone,
  privacy: Shield,
  about: InfoBox,
  game: Package,
  window: WindowFrame,
  content: Bulletlist,
  memory: MemoryStick,
  java: Terminal,
  server: Server,
};

/** The scroller a page lives in: the screen frame's own. */
function scrollerOf(element: Element | null): HTMLElement | null {
  for (let at = element?.parentElement ?? null; at; at = at.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

/** The index of a long settings page: a key per part, its glyph in a slot. A key moves the page to its part; the part
 *  in view stands pressed (`aria-current`), never lit, since nothing is chosen. */
export function JumpLinks({ jumps }: { jumps: Jump[] }) {
  const { t } = useTranslation();
  const nav = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState(jumps[0]?.key);
  const keys = jumps.map((jump) => `${jump.key}:${jump.target}`).join('|');
  useEffect(() => {
    const root = nav.current?.closest('[data-jump-root]');
    const scroller = scrollerOf(nav.current);
    if (!root || !scroller) return;
    // The part in view is the last whose start has reached the top of the scroller (6rem in); at the very end, the last
    // part, which may never reach the top.
    const update = () => {
      const line = scroller.getBoundingClientRect().top + 96;
      let at = jumps[0]?.key;
      for (const jump of jumps) {
        const target = root.querySelector(jump.target);
        if (target && target.getBoundingClientRect().top <= line) at = jump.key;
      }
      if (scroller.scrollHeight > scroller.clientHeight && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) at = jumps.at(-1)?.key;
      setCurrent(at);
    };
    update();
    scroller.addEventListener('scroll', update, { passive: true });
    return () => scroller.removeEventListener('scroll', update);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `keys` stands for the jumps
  }, [keys]);
  return (
    <nav ref={nav} aria-label={t('instanceSettings.jumpLabel')} className="jump-nav" data-jump-index>
      <ul className="jump-keys">
        {jumps.map((jump) => {
          const Glyph = GLYPH[jump.key];
          return (
            <li key={jump.key} className="min-w-0">
              <button
                type="button"
                className="seg jump-key"
                aria-current={current === jump.key ? 'location' : undefined}
                // Looked up within the page the links belong to, so a target is whatever is there at the click.
                onClick={(event) => reveal(event.currentTarget.closest('[data-jump-root]')?.querySelector(jump.target) ?? null, jump.block)}
              >
                {Glyph && (
                  <span className="jump-slot" aria-hidden>
                    <Glyph className="h-4 w-4" />
                  </span>
                )}
                <span className="truncate">{jump.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
