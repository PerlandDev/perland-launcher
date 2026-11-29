import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoBox } from '../../ui/Icon';

// Marks the translation's slots, so the owner's names go in as text nodes and are never read as markup.
const TEAM = '⁣team⁣';
const SERVER = '⁣server⁣';

/** "Sold by <team>, not Perland": the launcher's own voice beside every buy (blue-ink info), never the owner's styling. */
export function SoldBy({ team, server, className }: { team: string; server: string; className?: string }) {
  const { t } = useTranslation();
  const text = t('serverRoom.store.soldBy', { team: TEAM, server: SERVER });
  const parts: ReactNode[] = text.split(/(⁣team⁣|⁣server⁣)/).map((part, i) =>
    part === TEAM ? <b key={i}>{team}</b> : part === SERVER ? <Fragment key={i}>{server}</Fragment> : part,
  );
  return (
    <p role="note" className={['sold-by', className].filter(Boolean).join(' ')}>
      <InfoBox className="sold-by-icon" aria-hidden />
      <span>{parts}</span>
    </p>
  );
}
