import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { commands } from '../../ipc/commands';
import { describeError } from '../../ipc/errors';
import type { PackageView, ServerSiteView } from '../../ipc/schema';
import { useActiveAccountName } from '../../state/queries';
import { navigate } from '../../state/route';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Check, ChevronDown } from '../../ui/Icon';
import { splitOwnerText } from './ownerText';
import { formatAmount, renewalTag, renewalTerms } from './price';
import { categoryOf } from './storeCategories';
import { PackageArt, Price } from './storeParts';
import { SoldBy } from './SoldBy';

/** A Java name, or with Java and Bedrock also Floodgate's dotted Bedrock name. The Engine checks it again. */
function validMinecraftName(name: string, bedrock: boolean): boolean {
  return (bedrock ? /^\.?[A-Za-z0-9_]{3,16}$/ : /^[A-Za-z0-9_]{3,16}$/).test(name);
}

/** One package: its art, name, tags, description and what it gives, beside the action plate (price, the Minecraft name,
 *  Buy lit as the screen's one amber key, the renewal words and the seller). Buy opens Stripe's page in the browser. */
export function PackagePage({
  invite,
  site,
  packageId,
  onBuyStarted,
  reportKey,
}: {
  invite: string;
  site: ServerSiteView;
  packageId: string;
  onBuyStarted: (receiptKey: string) => void;
  reportKey: ReactNode;
}) {
  const { t } = useTranslation();
  const pkg = site.packages.find((p) => p.id === packageId);
  const back = (
    <Button variant="ghost" className="store-back" onClick={() => navigate({ name: 'server-room', invite, tab: 'store' })} icon={<ChevronDown className="rotate-90" aria-hidden />}>
      {t('serverRoom.store.back')}
    </Button>
  );
  if (!pkg)
    return (
      <div className="store">
        {back}
        <p className="store-empty">{t('serverRoom.store.gone')}</p>
      </div>
    );
  return <Package invite={invite} site={site} pkg={pkg} back={back} onBuyStarted={onBuyStarted} reportKey={reportKey} />;
}

function Package({
  invite,
  site,
  pkg,
  back,
  onBuyStarted,
  reportKey,
}: {
  invite: string;
  site: ServerSiteView;
  pkg: PackageView;
  back: ReactNode;
  onBuyStarted: (receiptKey: string) => void;
  reportKey: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const lang = site.page.language ?? undefined;
  const { paragraphs, items } = splitOwnerText(pkg.description);
  const top = useRef<HTMLDivElement>(null);
  // The page opens at its top, wherever the grid was scrolled to.
  useEffect(() => {
    top.current?.closest('.room-panel')?.scrollTo?.({ top: 0 });
  }, []);
  return (
    <div ref={top} className="store-package">
      <div className="min-w-0">
        {back}
        <div className="store-package-head">
          <PackageArt invite={invite} pkg={pkg} large />
          <div className="min-w-0">
            <h2 className="store-package-name font-display" lang={lang}>
              {pkg.name}
            </h2>
            <ul className="store-tags" aria-label={t('serverRoom.store.categoriesLabel')}>
              <li className="tag">{t(`serverRoom.store.category.${categoryOf(pkg)}`)}</li>
              <li className="tag">{renewalTag(pkg.kind, i18n.language, pkg.interval, pkg.durationDays)}</li>
              <li className="tag">{pkg.bedrock ? t('serverRoom.store.javaBedrock') : t('serverRoom.store.java')}</li>
            </ul>
            {paragraphs.map((line, i) => (
              <p key={i} className="store-package-text" lang={lang}>
                {line}
              </p>
            ))}
          </div>
        </div>
        {items.length > 0 && (
          <section className="store-gets">
            <h3 className="font-bold">{t('serverRoom.store.whatYouGet')}</h3>
            <ul aria-label={t('serverRoom.store.whatYouGet')} lang={lang}>
              {items.map((line, i) => (
                <li key={i}>
                  <Check className="store-check" aria-hidden />
                  {line}
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="store-foot">{reportKey}</p>
      </div>
      <aside className="store-plate panel">
        <Price pkg={pkg} lang={i18n.language} large />
        {site.selling ? <BuyForm invite={invite} pkg={pkg} onBuyStarted={onBuyStarted} /> : <p className="text-ink-dim">{t('serverRoom.store.notSelling')}</p>}
        <div className="store-plate-rule" />
        <SoldBy team={site.team} server={site.name} />
      </aside>
    </div>
  );
}

function BuyForm({ invite, pkg, onBuyStarted }: { invite: string; pkg: PackageView; onBuyStarted: (receiptKey: string) => void }) {
  const { t, i18n } = useTranslation();
  const active = useActiveAccountName();
  const [name, setName] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  // The active account fills the field until the player types (a friend's name, to gift it).
  const value = name ?? active ?? '';
  const [opened, setOpened] = useState(false);
  const buy = useMutation({
    mutationFn: (minecraftName: string) => commands.storeBuy(invite, pkg.id, minecraftName),
    onSuccess: ({ receiptKey }) => {
      setOpened(true);
      onBuyStarted(receiptKey);
    },
  });
  const valid = validMinecraftName(value.trim(), pkg.bedrock);
  const nameError = checked && !valid ? t(pkg.bedrock ? 'serverRoom.store.nameBadBedrock' : 'serverRoom.store.nameBad') : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!valid || buy.isPending) return;
    buy.mutate(value.trim());
  };
  const error = buy.isError ? describeError(i18n, buy.error) : null;
  const price = formatAmount(pkg.priceMinor, pkg.currency, i18n.language);
  return (
    <form className="store-buy" onSubmit={submit} noValidate>
      <Field label={t('serverRoom.store.minecraftName')} hint={t('serverRoom.store.nameHint')} error={nameError}>
        <input
          className="field-input"
          value={value}
          maxLength={17}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setName(e.target.value);
            setChecked(false);
          }}
        />
      </Field>
      <Button type="submit" variant="primary" size="lg" className="store-buy-key" disabled={buy.isPending}>
        {t('serverRoom.store.buy', { price })}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-coral">
          {error.message}
          {error.fix && <span className="block text-ink-dim">{error.fix}</span>}
        </p>
      )}
      {/* The hand-off dialog (Task 7) takes this place; until then the plate says where the payment went. */}
      {opened && !error && (
        <p role="status" className="info-line store-opened">
          {t('serverRoom.store.opened')}
        </p>
      )}
      <p className="text-sm text-ink-dim">{renewalTerms(pkg.kind, i18n.language, pkg.interval)}</p>
    </form>
  );
}
