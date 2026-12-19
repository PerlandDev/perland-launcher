/** Instance settings → Java lists the Javas on this computer three to a page, so a computer with many keeps the card short. */
export const JAVA_PAGE = 3;

/** How many pages `count` Javas fill: always one, even for none. */
export const pageCount = (count: number): number => Math.max(1, Math.ceil(count / JAVA_PAGE));

/** The page the Java at `index` is on; the first page for -1 (none chosen). */
export const pageOf = (index: number): number => (index < 0 ? 0 : Math.floor(index / JAVA_PAGE));
