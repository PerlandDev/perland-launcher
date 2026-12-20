import { ChevronLeft, ChevronRight } from 'pixelarticons/react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';

/** Previous and next keys around "Page 1 of 3", shown only when the list fills more than one page. */
export function Pager({ label, page, pages, onTurn }: { label: string; page: number; pages: number; onTurn: (page: number) => void }) {
  const { t } = useTranslation();
  if (pages < 2) return null;
  return (
    <nav aria-label={label} className="flex items-center gap-2">
      <Button
        size="icon"
        icon={<ChevronLeft />}
        aria-label={t('common.pagePrev')}
        title={t('common.pagePrev')}
        disabled={page === 0}
        onClick={() => onTurn(page - 1)}
      />
      <span role="status" className="tabular text-sm text-ink-dim">
        {t('common.page', { page: page + 1, pages })}
      </span>
      <Button
        size="icon"
        icon={<ChevronRight />}
        aria-label={t('common.pageNext')}
        title={t('common.pageNext')}
        disabled={page === pages - 1}
        onClick={() => onTurn(page + 1)}
      />
    </nav>
  );
}
