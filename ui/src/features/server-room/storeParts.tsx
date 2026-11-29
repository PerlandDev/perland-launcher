import type { PackageView } from '../../ipc/schema';
import { usePackageImage } from '../../state/queries';
import { formatAmount, priceTerm } from './price';

/** "$9.99 every month": the amount set heavy and tabular, what it buys in ink-dim beside it. */
export function Price({ pkg, lang, large = false }: { pkg: PackageView; lang: string; large?: boolean }) {
  return (
    <p className={large ? 'store-price store-price-lg' : 'store-price'}>
      <b>{formatAmount(pkg.priceMinor, pkg.currency, lang)}</b> <span>{priceTerm(pkg.kind, lang, pkg.interval, pkg.durationDays)}</span>
    </p>
  );
}

/** The package's picture, or a tile with its first word (`initial`: its first letter) in the server's colour. Pictures are the Engine's own
 *  re-encoded images, fetched by the core. */
export function PackageArt({ invite, pkg, large = false, initial = false }: { invite: string; pkg: PackageView; large?: boolean; initial?: boolean }) {
  const image = usePackageImage(invite, pkg.id, pkg.imageVersion);
  const word = pkg.name.trim().split(/\s+/)[0] ?? '';
  // A small tile (the list's preview) holds only the word's first letter.
  const label = !initial && [...word].length <= 9 ? word : [...word][0];
  return (
    <div className={large ? 'store-art store-art-lg' : 'store-art'} aria-hidden>
      {image.data ? <img src={image.data} alt="" /> : <span className="store-art-word">{label}</span>}
    </div>
  );
}
