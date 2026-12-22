import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import mark from '../../assets/mark.svg';
import { InstanceThumb } from '../../art/InstanceThumb';
import { applyLanguage, LANGUAGES } from '../../i18n';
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
import { Brush, Download, ExternalLink, Folder, InfoBox, Megaphone, MemoryStick, SettingsCog, Shield } from '../../ui/Icon';
import { MemorySlider } from '../../ui/MemorySlider';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { ScreenLoading } from '../../ui/ScreenLoading';
import { Select } from '../../ui/Select';
import { Toggle } from '../../ui/Toggle';
import { useSingleFlight } from '../../ui/useSingleFlight';
import { Diagnostics } from './Diagnostics';
import { LauncherUpdates } from './LauncherUpdates';
import { useSettingsDraft } from './useSettingsDraft';
import { SettingsTabs } from '../../ui/SettingsTabs';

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

  const graphicsOptions: { value: GraphicsCard; label: string }[] = [
    { value: 'automatic', label: t('settings.graphics.automatic') },
    // Without a card built into the processor, the two are named by what they do.
    { value: 'dedicated', label: t(graphics.integrated ? 'settings.graphics.dedicated' : 'settings.graphics.performance') },
    { value: 'integrated', label: t(graphics.integrated ? 'settings.graphics.integrated' : 'settings.graphics.saving') },
  ];

  // What About says, in its part on a narrow page and in the side plate on a wide one.
  const identity = (
    <div className="settings-id">
      <img src={mark} alt="" width={56} height={48} />
      <div className="min-w-0">
        <p className="settings-id-name">{t('app.name')}</p>
        <p className="settings-id-line">
          {t('settings.version', { version: appInfo.data.version })}
          {appInfo.data.build === 'dev' && ` · ${t('settings.devBuild')}`}
          {appInfo.data.build === 'beta' && ` · ${t('settings.betaBuild')}`}
        </p>
      </div>
    </div>
  );
  const licence = (
    <div className="grid gap-3">
      <div className="grid min-w-0 gap-1">
        <p>{t('settings.license')}</p>
        <p className="text-sm text-ink-dim">{t('settings.notOfficial')}</p>
      </div>
      <div className="key-fill flex flex-wrap gap-3">
        <Button icon={<ExternalLink />} onClick={() => open(() => openUrl(LICENSE))}>
          {t('settings.licenseLink')}
        </Button>
        <Button icon={<ExternalLink />} onClick={() => open(() => openUrl(SOURCE))}>
          {t('settings.source')}
        </Button>
      </div>
    </div>
  );

  return (
    <ScreenFrame
      title={t('settings.title')}
      onBack={home}
      wide
      // A live region, so a screen reader hears that a change went through.
      actions={
        <p role="status" className="text-sm text-ink-dim">
          {draft ? t('common.saving') : saved ? t('common.saved') : ''}
        </p>
      }
    >
      <SettingsTabs
        label={t('settings.title')}
        asideWideOnly
        aside={
          <>
            <h2 id="about-heading" className="sr-only">
              {t('settings.about')}
            </h2>
            {identity}
            <hr />
            {licence}
          </>
        }
        tabs={[
          {
            id: 'general',
            label: t('settings.groups.general'),
            hint: t('settings.hints.general'),
            icon: SettingsCog,
            content: (
              <>
                <Select
                  label={t('settings.language')}
                  value={data.language ?? 'system'}
                  options={[
                    { value: 'system', label: t('settings.languageSystem') },
                    ...LANGUAGES.map((l) => ({ value: l.lang, label: l.name })),
                  ]}
                  onChange={(value) => {
                    const language = value === 'system' ? null : (value as Lang);
                    applyLanguage(language);
                    edit({ language });
                  }}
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
                {/* The look is Personalize's alone (the brush); one quiet row keeps a player who looks here on their way. */}
                <div className="flex items-center justify-between gap-6">
                  <div className="min-w-0">
                    <p className="font-semibold">{t('settings.appearance')}</p>
                    <p className="text-sm text-ink-dim">{t('settings.personalizeHint')}</p>
                  </div>
                  <Button icon={<Brush />} className="flex-none" onClick={() => navigate({ name: 'personalize' })}>
                    {t('settings.personalizeLink')}
                  </Button>
                </div>
                <div className="grid gap-2">
                  <p className="font-semibold">{t('settings.dataFolder')}</p>
                  {/* The whole path, wrapping where it must: a cut-off folder is no use to someone looking for it. */}
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="selectable min-w-[12rem] flex-1 font-mono text-sm break-all text-ink-dim">{appInfo.data.dataDir}</p>
                    <Button icon={<Folder />} onClick={() => open(() => commands.openFolder({ kind: 'data' }))}>
                      {t('common.openFolder')}
                    </Button>
                  </div>
                </div>
              </>
            ),
          },
          {
            id: 'performance',
            label: t('settings.groups.performance'),
            hint: t('settings.hints.performance'),
            icon: MemoryStick,
            content: (
              <>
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
                {/* The launcher's own animations, whatever Windows asks: many players turn the system's off for speed. */}
                <div className="flex items-start justify-between gap-6">
                  <div>
                    <p className="font-semibold" aria-hidden>
                      {t('settings.motion')}
                    </p>
                    <p className="text-sm text-ink-dim">{t('settings.motionHint')}</p>
                  </div>
                  <Toggle checked={data.motion === 'full'} label={t('settings.motion')} onChange={(on) => edit({ motion: on ? 'full' : 'reduced' })} />
                </div>
                {/* Three choices, all on view: keys like every other choice here, not a list to open. */}
                <fieldset className="grid gap-1.5" disabled={graphics.status !== 'choose'} aria-describedby="graphics-hint">
                  <legend className="mb-1.5 font-semibold">{t('settings.graphics.label')}</legend>
                  <div className="key-fill flex flex-wrap gap-2">
                    {graphicsOptions.map((option) => (
                      <label key={option.value} className="seg" data-checked={data.graphicsCard === option.value ? '' : undefined}>
                        <input
                          type="radio"
                          name="graphics-card"
                          className="sr-only"
                          checked={data.graphicsCard === option.value}
                          onChange={() => edit({ graphicsCard: option.value })}
                        />
                        {option.label}
                      </label>
                    ))}
                  </div>
                  <p id="graphics-hint" className="mt-1 text-sm text-ink-dim">
                    {graphicsHint}
                  </p>
                </fieldset>
              </>
            ),
          },
          {
            id: 'updates',
            label: t('settings.groups.updates'),
            hint: t('settings.hints.updates'),
            icon: Download,
            content: <LauncherUpdates appInfo={appInfo.data} choice={data.updateChannel} onChannel={(updateChannel) => edit({ updateChannel })} />,
          },
          {
            id: 'help',
            label: t('settings.help.title'),
            hint: t('settings.hints.help'),
            icon: Megaphone,
            content: (
              <>
                <p className="text-sm text-ink-dim">{t('settings.help.body')}</p>
                <div className="key-fill flex flex-wrap gap-3">
                  <Button icon={<DiscordLogo />} onClick={() => open(() => openUrl(DISCORD_INVITE))}>
                    {t('settings.help.discord')}
                  </Button>
                </div>
                <Diagnostics />
              </>
            ),
          },
          {
            id: 'privacy',
            label: t('settings.privacy.title'),
            hint: t('settings.hints.privacy'),
            icon: Shield,
            content: (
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
            ),
          },
          {
            // On a wide page the side plate says all this, so the part is offered only while the page is narrow.
            id: 'about',
            label: t('settings.about'),
            hint: t('settings.hints.about'),
            icon: InfoBox,
            narrowOnly: true,
            content: (
              <>
                {identity}
                {licence}
              </>
            ),
          },
        ]}
      />
    </ScreenFrame>
  );
}
