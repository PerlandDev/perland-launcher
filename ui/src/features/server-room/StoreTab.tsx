import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { describeError } from '../../ipc/errors';
import { commands } from '../../ipc/commands';
import type { PackageView, ReportReason, ServerSiteView } from '../../ipc/schema';
import { navigate } from '../../state/route';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { splitOwnerText } from './ownerText';
import { PackagePage } from './PackagePage';
import { currencyName } from './price';
import { SoldBy } from './SoldBy';
import { CATEGORIES, categoryOf, type Category } from './storeCategories';
import { PackageArt, Price } from './storeParts';

/** The Room's Store tab: category keys, the package grid (a list whose keys open each package's page; Buy is never on a
 *  card), Compare ranks, the sold-by line, the currency line and Report this store. With `packageId`, the package's page. */
export function StoreTab({
  invite,
  site,
  packageId,
  onBuyStarted,
}: {
  invite: string;
  site: ServerSiteView;
  packageId?: string;
  onBuyStarted: (receiptKey: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [compare, setCompare] = useState(false);
  const [reporting, setReporting] = useState(false);
  const report = <ReportStore invite={invite} server={site.name} open={reporting} onClose={() => setReporting(false)} />;
  const reportKey = (
    <button type="button" className="manage-link" onClick={() => setReporting(true)}>
      {t('serverRoom.store.report.open')}
    </button>
  );

  if (packageId !== undefined) {
    return (
      <>
        <PackagePage key={packageId} invite={invite} site={site} packageId={packageId} onBuyStarted={onBuyStarted} reportKey={reportKey} />
        {report}
      </>
    );
  }

  const present = CATEGORIES.filter((c) => site.packages.some((p) => categoryOf(p) === c));
  const shown = category === 'all' ? site.packages : site.packages.filter((p) => categoryOf(p) === category);
  const ranks = site.packages.filter((p) => categoryOf(p) === 'rank');
  const currency = site.packages[0]?.currency;
  const featured = (p: PackageView) => p.featured || p.id === site.page.featuredPackageId;
  const lang = site.page.language ?? undefined;
  return (
    <div className="store">
      {!site.selling && site.packages.length > 0 && <p className="text-ink-dim">{t('serverRoom.store.notSelling')}</p>}
      {site.packages.length === 0 ? (
        <p className="store-empty">{t('serverRoom.store.none')}</p>
      ) : (
        <>
          <div className="store-bar">
            {present.length > 1 && !compare && (
              <div role="group" aria-label={t('serverRoom.store.categoriesLabel')} className="store-cats">
                {(['all', ...present] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="seg store-cat"
                    aria-pressed={category === c}
                    data-checked={category === c ? '' : undefined}
                    onClick={() => setCategory(c)}
                  >
                    {c === 'all' ? t('serverRoom.store.all') : t(`serverRoom.store.categories.${c}`)}
                  </button>
                ))}
              </div>
            )}
            {ranks.length > 1 && (
              <Button className="store-compare" aria-pressed={compare} onClick={() => setCompare((v) => !v)}>
                {t('serverRoom.store.compare')}
              </Button>
            )}
          </div>
          {compare ? (
            <CompareRanks ranks={ranks} lang={lang} />
          ) : shown.length === 0 ? (
            <p className="store-empty">{t('serverRoom.store.empty')}</p>
          ) : (
            <ul aria-label={t('serverRoom.store.packagesLabel')} className="store-grid">
              {shown.map((p) => (
                <li key={p.id} className="store-card panel" data-featured={featured(p) ? '' : undefined}>
                  <PackageArt invite={invite} pkg={p} />
                  <div className="store-card-head">
                    <h3 className="store-card-name" lang={lang}>
                      {p.name}
                    </h3>
                    {featured(p) && <span className="tag">{t('serverRoom.store.featured')}</span>}
                  </div>
                  <Price pkg={p} lang={i18n.language} />
                  <CardLines text={p.description} lang={lang} />
                  <Button
                    className="store-card-open"
                    aria-label={t('serverRoom.store.seePackageNamed', { name: p.name })}
                    onClick={() => navigate({ name: 'server-room', invite, tab: 'store', packageId: p.id })}
                  >
                    {t('serverRoom.store.seePackage')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <SoldBy team={site.team} server={site.name} />
      <p className="store-foot">
        {currency && <span>{t('serverRoom.store.pricesIn', { currency: currencyName(currency, i18n.language) })}</span>}
        {reportKey}
      </p>
      {report}
    </div>
  );
}

/** A card shows the package's list lines (four at most), or its first paragraph when it has none. */
function CardLines({ text, lang }: { text: string; lang: string | undefined }) {
  const { paragraphs, items } = splitOwnerText(text);
  if (items.length > 0)
    return (
      <ul className="store-lines" lang={lang}>
        {items.slice(0, 4).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    );
  if (paragraphs[0])
    return (
      <p className="store-card-text" lang={lang}>
        {paragraphs[0]}
      </p>
    );
  return null;
}

/** The ranks side by side: price, then what each gives, so a player sees what a step up adds. */
function CompareRanks({ ranks, lang }: { ranks: PackageView[]; lang: string | undefined }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="store-compare-wrap panel">
      <table className="store-compare-table">
        <caption className="sr-only">{t('serverRoom.store.compareLabel')}</caption>
        <thead>
          <tr>
            <td />
            {ranks.map((p) => (
              <th key={p.id} scope="col" lang={lang}>
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t('serverRoom.store.price')}</th>
            {ranks.map((p) => (
              <td key={p.id}>
                <Price pkg={p} lang={i18n.language} />
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">{t('serverRoom.store.whatYouGet')}</th>
            {ranks.map((p) => {
              const { paragraphs, items } = splitOwnerText(p.description);
              return (
                <td key={p.id} lang={lang}>
                  {items.length > 0 ? (
                    <ul className="store-lines">
                      {items.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  ) : (
                    paragraphs.map((line, i) => <p key={i}>{line}</p>)
                  )}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const REASONS: ReportReason[] = ['pay_to_win', 'scam', 'inappropriate', 'other'];

/** Report this store: the play site's reasons and an optional note, sent to Perland (never to the team). */
function ReportStore({ invite, server, open, onClose }: { invite: string; server: string; open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const noteId = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const send = useMutation({ mutationFn: () => commands.storeReport(invite, reason!, note.trim()) });
  const close = () => {
    onClose();
    setReason(null);
    setNote('');
    send.reset();
  };
  const error = send.isError ? describeError(i18n, send.error) : null;
  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('serverRoom.store.report.title')}
      description={t('serverRoom.store.report.description', { server })}
      actions={
        send.isSuccess ? (
          <Button onClick={close}>{t('serverRoom.store.report.close')}</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              {t('serverRoom.store.report.cancel')}
            </Button>
            <Button variant="primary" disabled={!reason || send.isPending} onClick={() => send.mutate()}>
              {t('serverRoom.store.report.send')}
            </Button>
          </>
        )
      }
    >
      {send.isSuccess ? (
        <p role="status">{t('serverRoom.store.report.sent')}</p>
      ) : (
        <div className="grid gap-4">
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-sm font-semibold">{t('serverRoom.store.report.reasonLabel')}</legend>
            {REASONS.map((r) => (
              <label key={r} className="seg seg-row" data-checked={reason === r ? '' : undefined}>
                <input type="radio" name={noteId} className="sr-only" checked={reason === r} onChange={() => setReason(r)} />
                {t(`serverRoom.store.report.reasons.${r}`)}
              </label>
            ))}
          </fieldset>
          <Field label={t('serverRoom.store.report.note')}>
            <textarea className="field-input store-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="text-sm text-coral">
              {error.message}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
