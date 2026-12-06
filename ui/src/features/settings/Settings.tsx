import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import mark from '../../assets/mark.svg';
import { InstanceThumb } from '../../art/InstanceThumb';
import { applyLanguage } from '../../i18n';
import { commands } from '../../ipc/commands';
import { type GraphicsCard, type Lang } from '../../ipc/schema';

import { useAppInfo, useInstances, useSettings } from '../../state/queries';
import { WHAT_IS_SENT } from '../../state/privacy';
import { DISCORD_INVITE } from '../../state/support';
import { lastInstance, navigate } from '../../state/route';
import { pushError } from '../../state/toasts';
import { Button } from '../../ui/Button';
import { DiscordLogo } from '../../ui/DiscordLogo';
import { ErrorCard } from '../../ui/ErrorCard';
import { Brush, ExternalLink, Folder } from '../../ui/Icon';
import { MemorySlider } from '../../ui/MemorySlider';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { ScreenLoading } from '../../ui/ScreenLoading';
import { Select } from '../../ui/Select';
import { Toggle } from '../../ui/Toggle';
import { useSingleFlight } from '../../ui/useSingleFlight';
import { Diagnostics } from './Diagnostics';
import { LauncherUpdates } from './LauncherUpdates';
import { useSettingsDraft } from './useSettingsDraft';

const SOURCE = 'https://github.com/PerlandDev/perland-launcher';
const LICENSE = 'https://www.gnu.org/licenses/gpl-3.0.html';

export function Settings() {
  const { t } = useTranslation();
  const settings = useSettings();
  const appInfo = useAppInfo();
  const instances = useInstances();
  const { draft, saved, edit } = useSettingsDraft();
  const openOnce = useSingleFlight();
  const retryOnce = useSingleFlight();
  const data = draft ?? settings.data;
  const home = () => navigate({ name: 'home', id: null });

  const open = (action: () => Promise<unknown>) => openOnce((done) => void action().catch(pushError).finally(done));

  if (settings.isError || appInfo.isError) {
    const retry = () =>
      retryOnce(
        (done) =>
          void Promise.all([settings.isError && settings.refetch(), appInfo.isError && appInfo.refetch()]).finally(done),
      );
    return (
      <ScreenFrame title={t('settings.title')} onBack={home}>
        <div className="max-w-2xl">
          <ErrorCard error={settings.error ?? appInfo.error} actions={<Button onClick={retry}>{t('common.retry')}</Button>} />
        </div>
      </ScreenFrame>
    );
  }
  if (!data || !appInfo.data)
    return (
      <ScreenFrame title={t('settings.title')} onBack={home}>
        <ScreenLoading label={t('loading.settings')} onRetry={() => void Promise.all([settings.refetch(), appInfo.refetch()])} />
      </ScreenFrame>
    );

  // The memory line names the instance the player last opened, while it is still there and healthy.
  const lastId = lastInstance();
  const last = instances.data?.instances.find((instance) => instance.id === lastId) ?? null;
  const { graphics } = appInfo.data;
  const graphicsHint = [
    t(graphics.status === 'choose' ? 'settings.graphics.hint' : graphics.status === 'singleCard' ? 'settings.graphics.single' : 'settings.graphics.unsupported'),
    graphics.cards.length > 0 && t('settings.graphics.found', { cards: graphics.cards.join(', ') }),
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <ScreenFrame
      title={t('settings.title')}
      onBack={home}
      // A live region, so a screen reader hears that a change went through.
      actions={
        <p role="status" className="text-sm text-ink-dim">
          {draft ? t('common.saving') : saved ? t('common.saved') : ''}
        </p>
      }
    >
      <div className="grid max-w-2xl gap-10">
        {/* The look is Personalize's alone (the brush); one quiet line keeps a player who looks here on their way. */}
        <div className="note-plate items-center justify-between gap-4" data-lamp="none">
          <p className="text-sm">{t('settings.personalizeHint')}</p>
          <Button variant="ghost" icon={<Brush />} className="flex-none" onClick={() => navigate({ name: 'personalize' })}>
            {t('settings.personalizeLink')}
          </Button>
        </div>
        <Select
          label={t('settings.language')}
          value={data.language ?? 'system'}
          options={[
            { value: 'system', label: t('settings.languageSystem') },
            { value: 'en', label: t('settings.english') },
            { value: 'es', label: t('settings.spanish') },
          ]}
          onChange={(value) => {
            const language = value === 'system' ? null : (value as Lang);
            applyLanguage(language);
            edit({ language });
          }}
        />
        <div className="grid gap-2">
          <MemorySlider
            label={t('settings.memory')}
            valueMb={data.defaultMemoryMb}
            systemMb={appInfo.data.systemMemoryMb}
            onChange={(defaultMemoryMb) => edit({ defaultMemoryMb }, true)}
          />
          <p className="text-sm text-ink-dim">{t('settings.memoryEach')}</p>
          {/* A key, not a bare link: it wears the instance's own icon, as the rail does, so the player sees which one. */}
          {last && (
            <Button
              className="justify-self-start"
              icon={<InstanceThumb instance={last} />}
              onClick={() => navigate({ name: 'instanceSettings', id: last.id, focus: 'memory' })}
            >
              {t('settings.memoryFor', { name: last.name })}
            </Button>
          )}
        </div>
        <Select
          label={t('settings.graphics.label')}
          value={data.graphicsCard}
          disabled={graphics.status !== 'choose'}
          hint={graphicsHint}
          options={[
            { value: 'automatic', label: t('settings.graphics.automatic') },
            // Without a card built into the processor, the two are named by what they do.
            { value: 'dedicated', label: t(graphics.integrated ? 'settings.graphics.dedicated' : 'settings.graphics.performance') },
            { value: 'integrated', label: t(graphics.integrated ? 'settings.graphics.integrated' : 'settings.graphics.saving') },
          ]}
          onChange={(value) => edit({ graphicsCard: value as GraphicsCard })}
        />
        <div className="flex items-start justify-between gap-6">
          <div>
            <p className="font-semibold" aria-hidden>
              {t('settings.minimize')}
            </p>
            <p className="text-sm text-ink-dim">{t('settings.minimizeHint')}</p>
          </div>
          <Toggle checked={data.minimizeOnPlay} label={t('settings.minimize')} onChange={(minimizeOnPlay) => edit({ minimizeOnPlay })} />
        </div>
        <div className="grid gap-2">
          <p className="text-sm font-semibold">{t('settings.dataFolder')}</p>
          <div className="flex items-center gap-3">
            <p className="selectable min-w-0 flex-1 truncate font-mono text-sm text-ink-dim">{appInfo.data.dataDir}</p>
            <Button icon={<Folder />} onClick={() => open(() => commands.openFolder({ kind: 'data' }))}>
              {t('common.openFolder')}
            </Button>
          </div>
        </div>
        <LauncherUpdates appInfo={appInfo.data} choice={data.updateChannel} onChannel={(updateChannel) => edit({ updateChannel })} />
        <section className="grid gap-4" aria-labelledby="help-heading">
          <h2 id="help-heading" className="text-lg font-bold">
            {t('settings.help.title')}
          </h2>
          <p className="text-sm text-ink-dim">{t('settings.help.body')}</p>
          <div>
            <Button icon={<DiscordLogo />} onClick={() => open(() => openUrl(DISCORD_INVITE))}>
              {t('settings.help.discord')}
            </Button>
          </div>
        </section>
        <Diagnostics />
        <section className="grid gap-4" aria-labelledby="privacy-heading">
          <h2 id="privacy-heading" className="text-lg font-bold">
            {t('settings.privacy.title')}
          </h2>
          <div className="flex items-start justify-between gap-6">
            <div className="grid gap-1">
              <p className="font-semibold" aria-hidden>
                {t('settings.privacy.share')}
              </p>
              <p id="privacy-hint" className="text-sm text-ink-dim">
                {t('settings.privacy.shareHint')}
              </p>
              <button
                type="button"
                className="justify-self-start text-sm text-blue-ink underline underline-offset-4"
                onClick={() => open(() => openUrl(WHAT_IS_SENT))}
              >
                {t('settings.privacy.whatIsSent')}
              </button>
            </div>
            <Toggle
              checked={data.anonymousData === 'share'}
              label={t('settings.privacy.share')}
              onChange={(on) => edit({ anonymousData: on ? 'share' : 'dontShare' })}
            />
          </div>
        </section>
        <section className="panel grid gap-4 p-6" aria-labelledby="about-heading">
          <div className="flex items-center gap-4">
            <img src={mark} alt="" width={56} height={48} />
            <div>
              <h2 id="about-heading" className="font-display text-xl">{t('app.name')}</h2>
              <p className="text-sm text-ink-dim">
                {t('settings.version', { version: appInfo.data.version })}
                {appInfo.data.build === 'dev' && ` · ${t('settings.devBuild')}`}
                {appInfo.data.build === 'beta' && ` · ${t('settings.betaBuild')}`}
              </p>
            </div>
          </div>
          <p>{t('settings.license')}</p>
          <div className="flex flex-wrap gap-3">
            <Button icon={<ExternalLink />} onClick={() => open(() => openUrl(LICENSE))}>
              {t('settings.licenseLink')}
            </Button>
            <Button icon={<ExternalLink />} onClick={() => open(() => openUrl(SOURCE))}>
              {t('settings.source')}
            </Button>
          </div>
          <p className="text-sm text-ink-dim">{t('settings.notOfficial')}</p>
        </section>
      </div>
    </ScreenFrame>
  );
}
