import type { ReactNode } from 'react';
import { JumpLinks, type Jump } from '../features/instance-settings/JumpLinks';

export interface SettingsSection {
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * Settings and Instance settings: one column of cards, a section each, under an index of links to them. Every field
 * fills its card's width, so nothing is left empty beside it at any window size, and a new option only lengthens its
 * own card: nothing has to be balanced again. `jumps` replaces the index's one link a section when a page wants finer
 * ones (Instance settings' Memory and Java); each section is reached by its wrapper otherwise.
 */
export function SettingsStack({ sections, jumps, footer }: { sections: SettingsSection[]; jumps?: Jump[]; footer?: ReactNode }) {
  const links = jumps ?? sections.map((section) => ({ key: section.id, label: section.label, target: `[data-section="${section.id}"]` }));
  return (
    <div className="settings-stack" data-jump-root>
      <JumpLinks jumps={links} />
      <div className="settings-cards">
        {sections.map((section) => (
          <div key={section.id} data-section={section.id} className="grid scroll-mt-6">
            {section.content}
          </div>
        ))}
        {footer}
      </div>
    </div>
  );
}
