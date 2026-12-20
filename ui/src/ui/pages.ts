/** How many pages `count` items fill at `size` to a page: always one, even for none. */
export const pageCount = (count: number, size: number): number => Math.max(1, Math.ceil(count / size));

/** The page the item at `index` is on at `size` to a page; the first page for -1 (none chosen). */
export const pageOf = (index: number, size: number): number => (index < 0 ? 0 : Math.floor(index / size));
