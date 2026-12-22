import { useId, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { taskLabel } from '../ipc/errors';
import type { RunStateKind } from '../ipc/schema';
import type { ProgressView } from '../state/runStore';
import { formatBytes, formatCount } from './format';
import { Meter } from './Meter';

export interface PlayButtonProps {
  state: RunStateKind;
  progress: ProgressView | null;
  disabled?: boolean;
  disabledReason?: string;
  onPlay: () => void;
  onStop: () => void;
}

/** A label in Bungee on the face. A long one ("Deteniendo…" in Spanish) can run wider than the face, so it measures
 *  itself and steps down to three quarters of the size; anything still too wide ends in an ellipsis instead of running
 *  out of the button. Measured again when the words change and when the face is resized (Personalize's column). */
function PlayLabel({ children }: { children: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      delete el.dataset.fit;
      if (el.scrollWidth > el.clientWidth + 1) el.dataset.fit = 'tight';
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    // The face's width never follows the label's size, so stepping down can't set this off again.
    const observer = new ResizeObserver(fit);
    observer.observe(el.parentElement ?? el);
    return () => observer.disconnect();
  }, [children]);
  return (
    <span ref={ref} className="play-label">
      {children}
    </span>
  );
}

export function PlayButton({ state, progress, disabled, disabledReason, onPlay, onStop }: PlayButtonProps) {
  const { t, i18n } = useTranslation();
  const reasonId = useId();
  const lang = i18n.language;

  const waiting = state === 'checking' || state === 'asking' || state === 'queued' || state === 'syncing' || state === 'preparing' || state === 'waking';
  if (waiting) {
    const label =
      state === 'checking'
        ? progress?.task.key === 'server_pack_wait'
          ? taskLabel(i18n, progress.task)
          : t('play.checking')
        : state === 'asking'
          ? t('play.asking')
          : state === 'queued'
            ? t('play.queued')
            : state === 'waking'
              ? t('play.waking')
              : progress
                ? taskLabel(i18n, progress.task)
                : state === 'syncing'
                  ? t('play.syncing')
                  : t('play.preparing');
    const fraction = progress && progress.total > 0 ? progress.done / progress.total : 0;
    // Syncing and preparing fill the meter; the other waits (waking too) show it empty.
    const look = state === 'syncing' || state === 'preparing' ? 'preparing' : 'queued';
    return (
      <button type="button" className="play" data-state={look} onClick={onStop} aria-label={t('play.cancelLabel', { label })}>
        {/* The phase gets the face's full width (Spanish phases run long); Cancel rides the readout row,
            which every wait state keeps, so the face holds one height from checking to waking. */}
        <span className="truncate">{label}</span>
        <Meter value={fraction} label={label} decorative scan={state === 'checking' || state === 'waking'} />
        <span className="play-sub flex items-baseline gap-2 text-sm">
          {/* The MB figure is the honest part of the readout: only the file counts may truncate.
              Four-digit totals (a first install's assets) drop to "done/total"; the drawer keeps the sentence. */}
          <span className="flex min-w-0 flex-1 items-baseline font-normal">
            {progress && progress.total > 0 && (
              <>
                <span className="tabular truncate">
                  {t(progress.total >= 1000 ? 'play.filesShort' : 'play.files', {
                    count: progress.total,
                    done: formatCount(progress.done, lang),
                    total: formatCount(progress.total, lang),
                  })}
                </span>
                {progress.bytes > 0 && <span className="tabular flex-none whitespace-pre">{` · ${formatBytes(progress.bytes, lang)}`}</span>}
              </>
            )}
          </span>
          <span className="flex-none">{t('play.cancel')}</span>
        </span>
      </button>
    );
  }

  if (state === 'running' || state === 'stopping') {
    return (
      <button type="button" className="play" data-state="running" onClick={onStop} disabled={state === 'stopping'}>
        <PlayLabel>{state === 'stopping' ? t('play.stopping') : t('play.stop')}</PlayLabel>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        className="play"
        data-state="idle"
        onClick={onPlay}
        disabled={disabled}
        aria-describedby={disabled && disabledReason ? reasonId : undefined}
      >
        <PlayLabel>{t('play.play')}</PlayLabel>
      </button>
      {disabled && disabledReason && (
        <span id={reasonId} className="sr-only">
          {disabledReason}
        </span>
      )}
    </>
  );
}
