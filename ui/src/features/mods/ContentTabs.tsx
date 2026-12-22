import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { navigate, type ModsTab } from '../../state/route';

const MODS_TABS: ModsTab[] = ['mod', 'resource_pack', 'shader'];

/** Mods · Resource packs · Shaders. Each tab is a route of its own, so Back from Browse can return to it. A long tab's
 *  filter (`children`) sits at the end of the same row, and drops to a line of its own when the row has no room. */
export function ContentTabs({ id, active, children }: { id: string; active: ModsTab; children?: ReactNode }) {
  const { t } = useTranslation();
  const tabs = (
    <div role="tablist" aria-label={t('mods.screenTitle')} className="flex flex-wrap gap-2">
      {MODS_TABS.map((kind) => (
        <button
          key={kind}
          type="button"
          role="tab"
          className="seg"
          aria-selected={kind === active}
          data-checked={kind === active ? '' : undefined}
          onClick={() => navigate({ name: 'mods', id, tab: kind === 'mod' ? undefined : kind })}
        >
          {t(`mods.tabs.${kind}`)}
        </button>
      ))}
    </div>
  );
  // Always the row, filter or not: it keeps the focus ring's room above the tabs (see .content-tabs-row).
  return (
    <div className="content-tabs-row">
      {tabs}
      {children}
    </div>
  );
}
