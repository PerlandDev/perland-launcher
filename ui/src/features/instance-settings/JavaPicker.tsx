import { open } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import type { JavaFound } from '../../ipc/schema';
import { Button } from '../../ui/Button';
import { ErrorCard } from '../../ui/ErrorCard';
import { ExternalLink, WarningDiamond } from '../../ui/Icon';
import { Toggle } from '../../ui/Toggle';
import type { JavaChoice } from './useJavaChoice';

function JavaOption({ java, checked, onPick }: { java: JavaFound; checked: boolean; onPick: () => void }) {
  const { t } = useTranslation();
  // Temurin is named only where it also fits: a recommended Java the game can't use helps no one.
  const note =
    java.recommended && (java.fit === null || java.fit === 'matches')
      ? t('instanceSettings.javaRecommended')
      : java.fit === 'matches'
        ? t('instanceSettings.javaFits')
        : null;
  return (
    <label className="seg seg-row" data-checked={checked ? '' : undefined}>
      <input type="radio" name="java-install" className="sr-only" checked={checked} onChange={onPick} />
      <span className="grid min-w-0 gap-0.5">
        <span>
          {java.vendor ?? 'Java'} {java.version}
          <span className="font-normal text-ink-dim"> · Java {java.major}</span>
          {note && <span className="font-normal text-ink-dim"> · {note}</span>}
        </span>
        <span className="selectable truncate font-mono text-xs font-normal text-ink-dim">{java.path}</span>
      </span>
    </label>
  );
}

/** Instance settings → Java: Automatic and the Java it uses, or the Javas found here and Browse. */
export function JavaPicker({ choice }: { choice: JavaChoice }) {
  const { t } = useTranslation();
  const { overview, chosen, path } = choice;
  const required = overview.data?.required ?? null;
  const installs = overview.data?.installs ?? [];
  const unlisted = path !== null && overview.isSuccess && !installs.some((j) => j.path === path);
  // Adoptium's Temurin is the suggested alternative to Automatic, offered when none here fits.
  const suggestTemurin = overview.isSuccess && required !== null && !installs.some((j) => j.recommended && j.fit === 'matches');

  const browse = async () => {
    try {
      const picked = await open({ multiple: false, directory: false, title: t('instanceSettings.javaFiles') });
      if (typeof picked === 'string') choice.choose(picked);
    } catch (error: unknown) {
      choice.failPick(error);
    }
  };

  return (
    <fieldset className="grid gap-3">
      {/* The settings' jump links land here. */}
      <legend id="java-heading" tabIndex={-1} className="mb-1.5 scroll-mt-6 font-semibold">
        {t('instanceSettings.java')}
      </legend>
      <div className="seg-line flex flex-wrap gap-2" data-stackable>
        {(['auto', 'custom'] as const).map((mode) => (
          <label key={mode} className="seg" data-checked={choice.mode === mode ? '' : undefined}>
            <input type="radio" name="java" className="sr-only" checked={choice.mode === mode} onChange={() => choice.setMode(mode)} />
            {mode === 'auto' ? t('instanceSettings.javaAuto') : t('instanceSettings.javaCustom')}
          </label>
        ))}
      </div>
      {choice.mode === 'auto' && (
        <p className="text-sm text-ink-dim">
          {required === null ? t('instanceSettings.javaUsesAutoUnknown') : t('instanceSettings.javaUsesAuto', { major: required })}
        </p>
      )}
      {choice.mode === 'custom' && (
        <div className="grid gap-3">
          {overview.isPending && <p className="text-sm text-ink-dim">{t('instanceSettings.javaSearching')}</p>}
          {overview.isSuccess && installs.length === 0 && !unlisted && <p className="text-sm text-ink-dim">{t('instanceSettings.javaNoneFound')}</p>}
          {overview.isError && <ErrorCard error={overview.error} />}
          {(installs.length > 0 || unlisted) && (
            <div role="radiogroup" aria-label={t('instanceSettings.javaOnComputer')} className="grid gap-3 pb-1">
              {unlisted &&
                (chosen ? (
                  <JavaOption java={chosen} checked onPick={() => {}} />
                ) : (
                  <p className="selectable truncate font-mono text-sm text-ink-dim">{path}</p>
                ))}
              {installs.map((java) => (
                <JavaOption key={java.path} java={java} checked={java.path === path} onPick={() => choice.choose(java.path)} />
              ))}
            </div>
          )}
          <div>
            <Button onClick={() => void browse()}>{t('instanceSettings.javaBrowse')}</Button>
          </div>
          {suggestTemurin && (
            <div className="grid gap-3">
              <p className="text-sm text-ink-dim">{t('instanceSettings.javaSuggestTemurin', { required })}</p>
              <div>
                <Button
                  icon={<ExternalLink />}
                  onClick={() => void openUrl(`https://adoptium.net/temurin/releases/?version=${required}`).catch(choice.failPick)}
                >
                  {t('instanceSettings.javaGetTemurin', { required })}
                </Button>
              </div>
            </div>
          )}
          {choice.probe?.isFetching && (
            <p role="status" className="text-sm text-ink-dim">
              {t('instanceSettings.javaChecking')}
            </p>
          )}
          {choice.probe?.isError && <ErrorCard error={choice.probe.error} />}
          {choice.pickError != null && <ErrorCard error={choice.pickError} />}
          {choice.mismatch && chosen && required !== null && (
            <div className="grid gap-3">
              <p role="alert" className="flex items-start gap-2 font-semibold">
                <WarningDiamond className="mt-0.5 h-5 w-5 flex-none text-coral" aria-hidden />
                {t(chosen.fit === 'too_old' ? 'instanceSettings.javaTooOld' : 'instanceSettings.javaNewer', {
                  minecraft: choice.minecraft,
                  required,
                  major: chosen.major,
                })}
              </p>
              <label className="flex items-center gap-3">
                <Toggle checked={choice.acknowledged} onChange={choice.acknowledge} label={t('instanceSettings.javaAnyway')} />
                <span aria-hidden>{t('instanceSettings.javaAnyway')}</span>
              </label>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
