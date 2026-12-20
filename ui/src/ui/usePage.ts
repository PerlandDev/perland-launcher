import { useState } from 'react';
import { pageCount, pageOf } from './pages';

/**
 * A long list a few at a time (Java on this computer, Accounts): which page is on view. It opens on the page of the
 * chosen item (`chosen`, its index), and again whenever another is chosen (`key` changes); the arrows turn it from
 * there. The page stays within the list as it shrinks.
 */
export function usePage({ count, size, chosen, key }: { count: number; size: number; chosen: number; key: string | null }) {
  const [turned, setTurned] = useState<{ key: string | null; page: number } | null>(null);
  const pages = pageCount(count, size);
  const page = Math.min(turned && turned.key === key ? turned.page : pageOf(chosen, size), pages - 1);
  return { page, pages, turn: (to: number) => setTurned({ key, page: to }), start: page * size, end: (page + 1) * size };
}
