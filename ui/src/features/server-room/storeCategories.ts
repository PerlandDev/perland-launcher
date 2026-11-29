import type { PackageView } from '../../ipc/schema';

/** The store's categories, in the order their keys show; anything else the Engine sends counts as `other`. */
export const CATEGORIES = ['rank', 'cosmetic', 'boost', 'convenience', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];
export const categoryOf = (p: PackageView): Category => ((CATEGORIES as readonly string[]).includes(p.category) ? (p.category as Category) : 'other');
