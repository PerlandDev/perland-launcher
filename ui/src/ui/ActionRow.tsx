import type { HTMLAttributes } from 'react';

type RowProps = HTMLAttributes<HTMLDivElement>;

/** A screen's save bar (its note and Save): stuck to the bottom on a solid ground band, centred, and 1.5rem wider than
 *  the form on each side, so it never shows what scrolls under it, with or without Glass. */
export function SaveBar({ className, ...props }: RowProps) {
  return (
    <div
      className={`sticky bottom-0 -mx-6 flex items-center justify-center gap-4 bg-ground px-6 py-4 shadow-[0_-1px_0_var(--color-line)] ${className ?? ''}`}
      {...props}
    />
  );
}

/** A form's last row (Cancel and Create): it follows the form after a separator instead of floating over it. */
export function FormActions({ className, ...props }: RowProps) {
  return <div className={`form-actions flex justify-end gap-3 ${className ?? ''}`} {...props} />;
}
