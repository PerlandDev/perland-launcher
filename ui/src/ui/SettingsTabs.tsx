import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode, type SVGProps } from 'react';
import { flushSync } from 'react-dom';
import { OPEN_PANEL } from './settingsPanels';

export interface SettingsTab {
  id: string;
  label: string;
  /** One line under the part's title: what it holds. */
  hint: string;
  content: ReactNode;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** The part's title id, for links and arrivals that land on it; `<id>-heading` otherwise. */
  headingId?: string;
  /** Offered only while the page is narrow: on a wide page the side plate holds what it says. */
  narrowOnly?: boolean;
}

/** The page's width from which the side plate stands beside the parts (62rem). */
const WIDE = 992;

/** Whether `root` is at least WIDE across, kept up as it resizes. */
function useWide(root: React.RefObject<HTMLElement | null>) {
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => setWide(el.clientWidth >= WIDE);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);
  return wide;
}

/**
 * Settings and Instance settings (2026-12-21), in the language of Mods & more: a row of keys, one per part, the chosen
 * one lit, and one part at a time on the ground under it, its title and a line on what it holds. Beside the parts on a
 * wide page stands one plate (`aside`): the instance and its Save, or what About says. `asideWideOnly` drops the plate
 * on a narrow page, where a `narrowOnly` part says the same instead. Every part stays on the page while another is open,
 * so nothing typed is lost; `openPanelOf` opens the one holding a field.
 */
export function SettingsTabs({
  label,
  tabs,
  initial,
  aside,
  asideWideOnly = false,
  footer,
}: {
  /** The tab row's name, for a screen reader. */
  label: string;
  tabs: SettingsTab[];
  initial?: string;
  aside?: ReactNode;
  asideWideOnly?: boolean;
  footer?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const wide = useWide(root);
  const offered = tabs.filter((tab) => !(wide && tab.narrowOnly));
  const [chosen, setChosen] = useState(initial ?? tabs[0]?.id);
  const current = offered.some((tab) => tab.id === chosen) ? chosen : offered[0]?.id;
  const keys = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const open = (event: Event) => {
      const id = (event.target as Element).closest<HTMLElement>('[data-settings-panel]')?.dataset.settingsPanel;
      if (id) flushSync(() => setChosen(id));
    };
    el.addEventListener(OPEN_PANEL, open);
    return () => el.removeEventListener(OPEN_PANEL, open);
  }, []);

  const move = (event: KeyboardEvent, at: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? offered.length - 1 : step ? (at + step + offered.length) % offered.length : -1;
    const next = offered[to];
    if (!next) return;
    event.preventDefault();
    setChosen(next.id);
    keys.current.get(next.id)?.focus();
  };

  const plate = aside !== undefined && (wide || !asideWideOnly);
  return (
    <div ref={root} className="settings-tabs" data-wide={wide ? '' : undefined}>
      <div role="tablist" aria-label={label} className="settings-tablist" data-jump-index>
        {offered.map((tab, at) => {
          const Icon = tab.icon;
          const on = tab.id === current;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                if (el) keys.current.set(tab.id, el);
                else keys.current.delete(tab.id);
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={on}
              aria-controls={`panel-${tab.id}`}
              tabIndex={on ? 0 : -1}
              className="seg"
              data-checked={on ? '' : undefined}
              onClick={() => setChosen(tab.id)}
              onKeyDown={(event) => move(event, at)}
            >
              {Icon && <Icon className="h-4 w-4 flex-none" aria-hidden />}
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>
      <div className="settings-body" data-plate={plate ? '' : undefined}>
        <div className="settings-panels">
          {offered.map((tab) => {
            const heading = tab.headingId ?? `${tab.id}-heading`;
            return (
              <section
                key={tab.id}
                role="tabpanel"
                id={`panel-${tab.id}`}
                aria-labelledby={heading}
                hidden={tab.id !== current}
                data-settings-panel={tab.id}
                className="settings-panel"
              >
                <header className="settings-panel-head">
                  <h2 id={heading} tabIndex={-1}>
                    {tab.label}
                  </h2>
                  <p>{tab.hint}</p>
                </header>
                {tab.content}
              </section>
            );
          })}
          {footer}
        </div>
        {plate && <aside className="panel settings-aside">{aside}</aside>}
      </div>
    </div>
  );
}
