import { useEffect, useEffectEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { ChevronDown } from './Icon';

/** Typing fields keep Alt+Left for the caret; toggles, radios and buttons don't use it. */
const NOT_TYPING = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'image']);

function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TYPING.has(target.type);
  return target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
}

/** The frame every non-home screen uses: a title row with optional back and actions, then content.
 *  With a back, Alt+Left goes back too, as in a browser or another launcher. */
export function ScreenFrame({
  title,
  subtitle,
  onBack,
  actions,
  wide,
  actionsBelow,
  head,
  backLabel,
  children,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actions?: ReactNode;
  /** A column that grows with the window up to 92rem instead of 48rem, for screens with a grid or a list. */
  wide?: boolean;
  /** The actions on their own row under the title, at every width (Mods & packs), instead of at the title's right. */
  actionsBelow?: boolean;
  /** A row under the title, in the header (New instance's modes). The title row and it share one block as wide as the
   *  wider of the two, so the actions end just inside the row's end in every language, and it stays in view. */
  head?: ReactNode;
  /** The back button's accessible name; "Back" by default. */
  backLabel?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const goBack = useEffectEvent(() => onBack?.());
  const hasBack = onBack !== undefined;
  useEffect(() => {
    if (!hasBack) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
      // A dialog over the screen owns the keyboard; leaving under it would strand its task.
      if (typingIn(event.target) || document.querySelector('dialog[open]')) return;
      // The webview would otherwise take it as its own history back.
      event.preventDefault();
      goBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasBack]);
  const label = backLabel ?? t('common.back');
  const titleBlock = (
    <div className="flex min-w-0 items-center gap-4">
      {onBack && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-keyshortcuts="Alt+ArrowLeft"
          title={t('common.backTitle', { label })}
          onClick={onBack}
          icon={<ChevronDown className="rotate-90" />}
        />
      )}
      <div className="min-w-0">
        {/* A long title (Usar un nuevo enlace de invitación) wraps onto a second line in a narrow window, never cut short. */}
        <h1 className="screen-title text-balance break-words font-display text-[2rem] leading-[35px]">{title}</h1>
        {subtitle && <p className="mt-2 text-ink-dim">{subtitle}</p>}
      </div>
    </div>
  );
  return (
    <section className="flex h-full flex-col" data-frame={wide ? 'wide' : 'narrow'}>
      {/* The header spans the same column as the content (plus its padding), so actions line up with it. Both are
          centred, so a large window shares its room evenly on both sides instead of leaving it all on the right. */}
      <header className={`screen-head mx-auto flex w-full ${wide ? 'max-w-[97rem]' : 'max-w-[56rem]'} ${actionsBelow ? 'flex-col items-start' : 'flex-wrap items-end justify-between'} gap-6 px-10 pt-9 pb-6`}>
        {head ? (
          // `relative`: visually hidden radios in the row (`.sr-only` is absolute) stay in it, as in the scroller (#121).
          <div className="relative grid w-fit max-w-full gap-6">
            <div className="flex flex-wrap items-end justify-between gap-6">
              {titleBlock}
              {actions && <div className="mr-5 flex flex-wrap gap-3">{actions}</div>}
            </div>
            {head}
          </div>
        ) : (
          <>
            {titleBlock}
            {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
          </>
        )}
      </header>
      {/* Bottom padding lives inside the scroller's content, so a sticky action row meets the scroller's edge.
          `relative` makes the scroller the containing block of visually hidden radios (`.sr-only` is absolute):
          otherwise they belong to the shell's `main`, and focusing one scrolls the whole frame away (#121). */}
      <div className="relative min-h-0 flex-1 overflow-auto px-10">
        <div className={`mx-auto pb-10 ${wide ? 'max-w-[92rem]' : 'max-w-[51rem]'}`}>{children}</div>
      </div>
    </section>
  );
}
