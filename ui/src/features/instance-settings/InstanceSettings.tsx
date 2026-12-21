import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { describeError, isLauncherError } from '../../ipc/errors';
import { inviteHost } from '../../ipc/inviteLink';
import type { Instance } from '../../ipc/schema';
import { useAppInfo, useInstances, useUpdateInstance } from '../../state/queries';
import { navigate, type InstanceSettingsFocus } from '../../state/route';
import { useRun } from '../../state/runStore';
import { Button } from '../../ui/Button';
import { ErrorCard } from '../../ui/ErrorCard';
import { Field } from '../../ui/Field';
import { Bulletlist, Copy, MemoryStick, Package, Server, Terminal, WindowFrame } from '../../ui/Icon';
import { copyText } from '../../ui/copyText';
import { MemorySlider } from '../../ui/MemorySlider';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { ScreenLoading } from '../../ui/ScreenLoading';
import { inviteOf, isPack, isServer, versionLine } from '../home/labels';
import { useVersionChoice } from '../new-instance/useVersionChoice';
import { VersionFields } from '../new-instance/VersionFields';
import { ContentSection } from './ContentSection';
import { GameWindowFields } from './GameWindowFields';
import { windowDraft, windowOf } from './gameWindow';
import { JavaPicker } from './JavaPicker';
import { reveal } from './reveal';
import { ServerTrustFields } from './ServerTrustFields';
import { useJavaChoice } from './useJavaChoice';
import { openPanelOf } from '../../ui/settingsPanels';
import { SettingsTabs } from '../../ui/SettingsTabs';
import { InstanceThumb } from '../../art/InstanceThumb';

/** The fields this screen saves, written the same way whatever order their keys came in, to tell an edit from what is
 *  saved. */
function settingsKey(instance: Instance): string {
  const sorted = (value: unknown): unknown =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => [k, sorted(v)]),
        )
      : value;
  const { name, game, updatePolicy, java, window } = instance;
  return JSON.stringify(sorted({ name, game, updatePolicy, java, window }));
}

function Form({ instance, systemMb, focus }: { instance: Instance; systemMb: number; focus?: InstanceSettingsFocus }) {
  const { t, i18n } = useTranslation();
  const choice = useVersionChoice(instance.game);
  const pack = isPack(instance);
  const server = isServer(instance);
  // A run saves the whole instance when it syncs, so the server link changes only while idle.
  const running = useRun(instance.id).state !== 'idle';
  const [policy, setPolicy] = useState(instance.updatePolicy);
  const [name, setName] = useState(instance.name);
  const [memoryMb, setMemoryMb] = useState(instance.java.memoryMb);
  const [javaArgs, setJavaArgs] = useState(instance.java.args);
  const [windowEdit, setWindowEdit] = useState(() => windowDraft(instance.window));
  const gameWindow = windowOf(windowEdit);
  const argsField = useRef<HTMLTextAreaElement>(null);
  const update = useUpdateInstance({ inline: true });

  // Any edit after a save (or a failed save) makes "Saved" or the old error stale.
  const touched = () => {
    if (update.isSuccess || update.isError) update.reset();
  };
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      touched();
      set(value);
    };
  const versions: typeof choice = {
    ...choice,
    setMinecraft: edit(choice.setMinecraft),
    setLoader: edit(choice.setLoader),
    setLoaderVersion: edit(choice.setLoaderVersion),
  };
  const minecraft = pack ? instance.game.minecraft : (choice.resolved.minecraft ?? instance.game.minecraft);
  const java = useJavaChoice(instance, minecraft, touched);

  // A refused argument belongs under its field; every other failure stays on the general card.
  const argsRefused = update.isError && isLauncherError(update.error) && update.error.code.startsWith('jvm_');
  const ready = (pack || choice.resolved.ready) && java.ready && gameWindow !== null;
  const next: Instance = {
    ...instance,
    name,
    game: pack ? instance.game : { minecraft, loader: choice.resolved.loader },
    updatePolicy: policy,
    java: { memoryMb, path: java.value, args: javaArgs },
    window: gameWindow ?? instance.window,
  };
  // Save is there only for a change: what was just saved counts as saved until the listing is read again.
  const saved = update.isSuccess && update.variables ? update.variables : instance;
  const changed = settingsKey(next) !== settingsKey(saved);
  const save = () =>
    update.mutate(next, {
      // A refused argument is shown under its field, in the Java part: that part opens and the field takes the focus.
      onError: (error) => {
        if (!isLauncherError(error) || !error.code.startsWith('jvm_')) return;
        openPanelOf(argsField.current);
        argsField.current?.focus();
      },
    });

  // An arrival with a focus (a "Choose a loader" elsewhere, say) opens on that part and lands on it. A pack picks its own
  // loader, so the Game title stands in for the choice it doesn't have.
  const root = useRef<HTMLDivElement>(null);
  const hasServer = server || !pack;
  const initial = focus === 'loader' ? 'game' : focus === 'memory' ? 'memory' : focus ? 'content' : undefined;
  useEffect(() => {
    if (!focus) return;
    const at = (selector: string) => root.current?.querySelector(selector) ?? null;
    if (focus === 'loader') reveal(at('input[name="loader"]:checked') ?? at('#game-heading'), 'center');
    else if (focus === 'memory') reveal(at('#memory-section input[type="range"]'), 'center');
    else reveal(at('#content-heading'));
  }, [focus]);

  return (
    <div ref={root}>
      <SettingsTabs
        label={t('instanceSettings.title')}
        initial={initial}
        aside={
          <>
            <div className="settings-id">
              <InstanceThumb instance={instance} size={48} />
              <div className="min-w-0">
                <p className="settings-id-name truncate">{instance.name}</p>
                <p className="settings-id-line">{versionLine(t, instance)}</p>
              </div>
            </div>
            <hr />
            <p role="status" className="text-sm text-ink-dim">
              {update.isSuccess ? t('common.saved') : t('instanceSettings.applyNote')}
            </p>
            <div className="settings-aside-act">
              <Button variant="primary" size="lg" disabled={!ready || !changed || update.isPending} onClick={save}>
                {update.isPending ? t('common.saving') : t('common.save')}
              </Button>
            </div>
          </>
        }
        footer={update.isError && !argsRefused ? <ErrorCard error={update.error} /> : undefined}
        tabs={[
          {
            id: 'game',
            label: t('instanceSettings.game'),
            hint: t(pack ? 'instanceSettings.hints.gamePack' : 'instanceSettings.hints.game'),
            icon: Package,
            content: (
              <>
                <Field label={t('home.nameLabel')}>
                  <input className="field-input" value={name} maxLength={64} onChange={(e) => edit(setName)(e.target.value)} />
                </Field>
                {pack ? (
                  <div className="grid gap-1">
                    <p>{versionLine(t, instance)}</p>
                    <p className="text-sm text-ink-dim">{t('instanceSettings.gameFromPack')}</p>
                  </div>
                ) : (
                  <>
                    <VersionFields choice={versions} />
                    {/* Without a loader the Mods and Shaders tabs stay empty; say what one is for, and which to pick. */}
                    {choice.loader === 'none' && <p className="info-line">{t('instanceSettings.loaderHint')}</p>}
                  </>
                )}
              {pack && !server && (
                <fieldset className="grid gap-3">
                  <legend className="mb-1.5 text-sm font-semibold">{t('instanceSettings.updates')}</legend>
                  <div className="key-fill flex flex-wrap gap-2">
                    {(['auto', 'ask', 'pinned'] as const).map((value) => (
                      <label key={value} className="seg" data-checked={policy === value ? '' : undefined}>
                        <input type="radio" name="updates" className="sr-only" checked={policy === value} onChange={() => edit(setPolicy)(value)} />
                        {t(value === 'auto' ? 'instanceSettings.updatesAuto' : value === 'ask' ? 'instanceSettings.updatesAsk' : 'instanceSettings.updatesPinned')}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              </>
            ),
          },
          {
            id: 'window',
            label: t('instanceSettings.window'),
            hint: t('instanceSettings.hints.window'),
            icon: WindowFrame,
            content: <GameWindowFields draft={windowEdit} onChange={edit(setWindowEdit)} />,
          },
          {
            id: 'content',
            label: t('mods.screenTitle'),
            hint: t('instanceSettings.hints.content'),
            icon: Bulletlist,
            content: <ContentSection instance={instance} />,
          },
          {
            id: 'memory',
            label: t('instanceSettings.memory'),
            hint: t('instanceSettings.hints.memory'),
            icon: MemoryStick,
            content: (
              <div id="memory-section">
                <MemorySlider label={t('instanceSettings.memory')} valueMb={memoryMb} onChange={edit(setMemoryMb)} systemMb={systemMb} />
              </div>
            ),
          },
          {
            id: 'java',
            label: t('instanceSettings.java'),
            hint: t('instanceSettings.hints.java'),
            icon: Terminal,
            content: (
              <>
                <JavaPicker choice={java} />
                <Field
                  label={t('instanceSettings.javaArgs')}
                  hint={t('instanceSettings.javaArgsHint')}
                  error={argsRefused ? describeError(i18n, update.error).message : null}
                >
                  <textarea
                    ref={argsField}
                    className="field-input resize-y font-mono text-sm"
                    rows={2}
                    spellCheck={false}
                    autoComplete="off"
                    value={javaArgs}
                    onChange={(e) => edit(setJavaArgs)(e.target.value)}
                  />
                </Field>
              </>
            ),
          },
          ...(hasServer
            ? [
                {
                  id: 'server',
                  label: t('server.settingsTitle'),
                  hint: t('instanceSettings.hints.server'),
                  icon: Server,
                  headingId: 'server-settings',
                  content: (
                    <>
                      {server && (
                        <>
                          <p>{t('server.settingsHost', { host: inviteHost(inviteOf(instance) ?? '') ?? '' })}</p>
                          <div className="key-fill flex flex-wrap gap-3">
                            <Button icon={<Copy />} onClick={() => void copyText(inviteOf(instance) ?? '')}>
                              {t('server.settingsCopyLink')}
                            </Button>
                            <Button
                              disabled={running}
                              aria-describedby={running ? 'relink-running' : undefined}
                              onClick={() => navigate({ name: 'joinServer', invite: '', relinkFor: instance.id })}
                            >
                              {t('server.useNewLink')}
                            </Button>
                          </div>
                          {running && (
                            <p id="relink-running" className="text-sm text-ink-dim">
                              {t('server.relinkRunning')}
                            </p>
                          )}
                          <ServerTrustFields
                            instance={instance}
                            running={running}
                            autoUpdate={policy !== 'ask'}
                            onAutoUpdate={(next) => edit(setPolicy)(next ? 'auto' : 'ask')}
                          />
                        </>
                      )}
                      {!pack && (
                        <>
                          <p>{t('server.linkSettingsBody')}</p>
                          <div className="key-fill flex flex-wrap gap-3">
                            <Button
                              disabled={running}
                              aria-describedby={running ? 'link-running' : undefined}
                              onClick={() => navigate({ name: 'joinServer', invite: '', linkFor: instance.id })}
                            >
                              {t('server.linkToServer')}
                            </Button>
                          </div>
                          {running && (
                            <p id="link-running" className="text-sm text-ink-dim">
                              {t('server.linkRunning')}
                            </p>
                          )}
                        </>
                      )}
                    </>
                  ),
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}

export function InstanceSettings({ id, focus }: { id: string; focus?: InstanceSettingsFocus }) {
  const { t } = useTranslation();
  const listing = useInstances();
  const appInfo = useAppInfo();
  const instance = listing.data?.instances.find((i) => i.id === id);
  return (
    <ScreenFrame title={t('instanceSettings.title')} subtitle={instance?.name} wide onBack={() => navigate({ name: 'home', id })}>
      {instance && appInfo.data ? (
        <Form key={instance.id} instance={instance} systemMb={appInfo.data.systemMemoryMb} focus={focus} />
      ) : listing.isPending || appInfo.isPending ? (
        <ScreenLoading label={t('loading.instance')} onRetry={() => void Promise.all([listing.refetch(), appInfo.refetch()])} />
      ) : null}
    </ScreenFrame>
  );
}
