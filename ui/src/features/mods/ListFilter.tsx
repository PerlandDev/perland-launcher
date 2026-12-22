import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModsTab } from '../../state/route';

const typing = (target: EventTarget | null) => target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));

/** The field that narrows a long Mods & packs tab to the rows whose names hold what the player types: Browse's search
 *  field, glyph and ✕ included. Ctrl+F (⌘F) or / puts the cursor in it, Escape or the ✕ empties it. */
export function ListFilter({ kind, total, value, onChange }: { kind: ModsTab; total: number; value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey) return;
      const find = event.key.toLowerCase() === 'f' && (event.ctrlKey || event.metaKey);
      const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !typing(event.target);
      if (!find && !slash) return;
      // The app already keeps the webview's own Find away (browserGuard); this takes its place.
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="list-filter">
      <input
        ref={input}
        type="search"
        className="field-input"
        aria-label={t('mods.filter.label')}
        placeholder={t(`mods.filter.placeholder.${kind}`, { count: total })}
        value={value}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !value) return;
          // Escape empties the field first; only an empty field lets it go on to close or go back.
          event.stopPropagation();
          onChange('');
        }}
      />
    </div>
  );
}
