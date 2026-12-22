import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SignInPrompt } from './features/accounts/SignInPrompt';
import { TrustDialog } from './features/trust/TrustDialog';
import { ActivityDrawer } from './features/activity/ActivityDrawer';
import { useActivity } from './state/activity';
import { Browse } from './features/browse/Browse';
import { CloseGuard } from './features/close-guard/CloseGuard';
import { DropZone } from './features/drop/DropZone';
import { FirstRun } from './features/first-run/FirstRun';
import { HeroCopy, Home } from './features/home/Home';
import { HeroPreview } from './features/home/heroPreview';
import { AllInstances } from './features/instances/AllInstances';
import { GlassBackdrop } from './features/glass/GlassBackdrop';
import { SeasonLayer } from './features/season/SeasonLayer';
import { DialogGlass } from './ui/dialogGlass';
import { InstanceSettings } from './features/instance-settings/InstanceSettings';
import { JoinServer } from './features/join/JoinServer';
import { ManageScreen } from './features/manage/ManageScreen';
import { AchievementsScreen } from './features/medals/AchievementsScreen';
import { Mods } from './features/mods/Mods';
import { NewInstance } from './features/new-instance/NewInstance';
import { Profile } from './features/profile/Profile';
import { QuickJump } from './features/quick-jump/QuickJump';
import { Rail } from './features/rail/Rail';
import { ServersScreen } from './features/servers-list/ServersScreen';
import { Personalize } from './features/personalize/Personalize';
import { Settings } from './features/settings/Settings';
import { prefetchSkinStudio } from './features/skins/loadSkinStudio';
import { SkinsScreen } from './features/skins/SkinsScreen';
import { TitleBar } from './features/titlebar/TitleBar';
import { WhatsNewOnLaunch } from './features/whats-new/WhatsNewOnLaunch';
import { applyLanguage } from './i18n';
import { applyAppearance, lookOf, type Appearance } from './state/appearance';
import { takeDeepLink } from './state/deepLink';
import { useSettings } from './state/queries';
import type { Instance } from './ipc/schema';
import { navigate, useRoute, type Route } from './state/route';
import { Button } from './ui/Button';
import { ErrorCard } from './ui/ErrorCard';
import { ScreenBoundary } from './ui/ScreenBoundary';
import { screenError } from './ui/screenError';
import { Toasts } from './ui/Toasts';
import { useSingleFlight } from './ui/useSingleFlight';
import { whenIdle } from './ui/whenIdle';
import { useHoldReveal } from './shell/revealGate';

/** Home's header as a still copy, for the background preview opened from anywhere (the rail's menu too). */
const heroCopy = (instance: Instance) => <HeroCopy instance={instance} />;

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <Home id={route.id} />;
    case 'mods':
      return <Mods id={route.id} tab={route.tab} />;
    case 'instanceSettings':
      return <InstanceSettings id={route.id} focus={route.focus} />;
    case 'newInstance':
      return <NewInstance key={route.link ?? route.file ?? 'new'} link={route.link} file={route.file} />;
    case 'browse':
      return <Browse route={route} />;
    case 'joinServer':
      return (
        <JoinServer
          key={`${route.invite}|${route.relinkFor ?? ''}|${route.linkFor ?? ''}`}
          invite={route.invite}
          relinkFor={route.relinkFor}
          linkFor={route.linkFor}
        />
      );
    case 'servers':
      return <ServersScreen />;
    case 'instances':
      return <AllInstances />;
    case 'manage':
      return <ManageScreen key={`${route.tenantId}/${route.stack}`} tenantId={route.tenantId} stack={route.stack} />;
    case 'skins':
      // three.js stays out of the start bundle: the studio loads on first visit, or in the shell's first idle moment.
      return <SkinsScreen skin={route.skin} account={route.account} />;
    case 'achievements':
      return <AchievementsScreen />;
    case 'settings':
      return <Settings />;
    case 'personalize':
      return <Personalize />;
    case 'profile':
      return <Profile add={route.add} />;
  }
}

/** A screen that broke while drawing: the error card in its place, with the way home. The title bar and the rail stay. */
function ScreenFailed({ error, reset }: { error: unknown; reset: () => void }) {
  const { t } = useTranslation();
  const goHome = () => {
    navigate({ name: 'home', id: null });
    // Home itself may be what broke: draw it again either way.
    reset();
  };
  return (
    <div className="grid h-full place-items-center p-10">
      <div className="w-full max-w-xl">
        <ErrorCard error={screenError('screen_failed', error)} actions={<Button onClick={goHome}>{t('loading.goHome')}</Button>} />
      </div>
    </div>
  );
}

/** The skin studio downloads ahead in the first quiet moment after the shell opens, so Skins opens at once. */
const PREFETCH_AFTER_MS = 4000;

/** What makes a move: another screen, or another instance on the same one. */
const placeKey = (route: Route) => `${route.name}:${'id' in route ? (route.id ?? '') : ''}`;

/** 0 or 1, flipping each time `key` changes. */
function useBeat(key: string): 0 | 1 {
  const [seen, setSeen] = useState<{ key: string; beat: 0 | 1 }>({ key, beat: 0 });
  if (seen.key !== key) setSeen({ key, beat: seen.beat === 0 ? 1 : 0 });
  return seen.key === key ? seen.beat : seen.beat === 0 ? 1 : 0;
}

function Shell() {
  const route = useRoute();
  const activity = useActivity();
  // The rail is 4.5rem of icons, or 15rem with names when the player widens it; the switch snaps.
  const settings = useSettings().data;
  const wide = settings?.railExpanded ?? false;
  // Glass: Home's chrome is glass over the art too, but its middle is the art itself, so only the chrome takes the glass.
  const backdrop = settings?.glass ? (route.name === 'home' ? 'home' : 'screen') : undefined;
  const beat = useBeat(placeKey(route));
  // Once the shell exists (after first run), pick up a link that started the app.
  useEffect(() => void takeDeepLink(), []);
  useEffect(() => whenIdle(prefetchSkinStudio, PREFETCH_AFTER_MS), []);
  return (
    // The rail's menu opens Change image too, so its background preview can draw Home's header from anywhere.
    <HeroPreview.Provider value={heroCopy}>
      {/* Over Glass every dialog is glass over the same art too (`DialogGlass`, read by `Dialog`). */}
      <DialogGlass.Provider value={backdrop ? <GlassBackdrop instance={route.name === 'home' ? route.id : null} variant="dialog" moving={route.name === 'home'} /> : null}>
      {/* Glass (Personalize): the instance's art lies behind the window and the title bar and rail are tinted glass over
          it, on every screen. On Home the middle is the art itself; elsewhere the screen is glass over it too. */}
      {backdrop && <GlassBackdrop instance={route.name === 'home' ? route.id : null} home={route.name === 'home'} />}
      <div className="grid h-full grid-rows-[2.75rem_1fr]" data-backdrop={backdrop}>
        <TitleBar />
        <div className={`grid min-h-0 ${wide ? 'grid-cols-[15rem_minmax(0,1fr)]' : 'grid-cols-[4.5rem_minmax(0,1fr)]'}`}>
          <Rail />
          {/* Activity rises over the screen, so nothing is padded for it. Home's art runs to the window's foot under the
              corner keys; every other screen keeps a 2.5rem lane for them, so they never sit on a sticky action row.
              `overflow-clip`, not `hidden`: a hidden box still scrolls to show a focused element, which would slide
              the screen and the drawer up and leave the window half empty (#121). Screens scroll inside themselves. */}
          <main className={`relative min-h-0 overflow-clip ${route.name === 'home' ? '' : 'screen-molding pb-10'}`}>
            {/* Each place arrives (app.css, "Arrivals") in the style Settings give: eased (the default), the arcade
                cabinet's own snapped frames, or not at all. The beat flips at every move, which replays the entrance without building the
                screen again. */}
            {/* Full-screen Activity covers the screen: it can't be reached, and only Home's art shows through the laminate. */}
            <div
              className="arrive"
              inert={activity.full}
              data-covered={activity.full ? '' : undefined}
              data-style={settings?.transitions ?? 'smooth'} data-arrive={route.name === 'home' ? 'home' : 'screen'} data-beat={beat}>
              {/* A screen that breaks shows an error card in its place, never a blank window; moving on lets it go. */}
              <ScreenBoundary resetKey={placeKey(route)} fallback={(error, reset) => <ScreenFailed error={error} reset={reset} />}>
                <Screen route={route} />
              </ScreenBoundary>
            </div>
            <ActivityDrawer home={route.name === 'home'} />
            {/* The whole window takes dropped mods, packs and modpacks; its overlay covers `main`, not the title bar. */}
            <DropZone />
          </main>
        </div>
      </div>
      {settings?.seasonal && <SeasonLayer home={route.name === 'home'} />}
      <QuickJump />
      </DialogGlass.Provider>
    </HeroPreview.Provider>
  );
}

/** The first-run gate depends on the settings, so without them the only safe thing to show is a way to try again. */
function SettingsFailed({ error, retry, busy }: { error: unknown; retry: () => Promise<unknown>; busy: boolean }) {
  const { t } = useTranslation();
  const retryOnce = useSingleFlight();
  return (
    <div className="grid h-full grid-rows-[2.25rem_1fr]">
      <TitleBar minimal />
      <main className="grid place-items-center p-10">
        <div className="w-full max-w-xl">
          <ErrorCard
            error={error}
            actions={
              <Button disabled={busy} onClick={() => retryOnce((done) => void retry().finally(done))}>
                {busy ? t('common.loading') : t('common.retry')}
              </Button>
            }
          />
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const settings = useSettings();
  const language = settings.data?.language ?? null;
  useEffect(() => applyLanguage(language), [language]);
  // Until the settings arrive, the look main.tsx applied from the mirror stays.
  const look = settings.data && lookOf(settings.data);
  const lookKey = look && JSON.stringify(look);
  useEffect(() => {
    if (lookKey) applyAppearance(JSON.parse(lookKey) as Appearance);
  }, [lookKey]);

  // A retry puts the query back to pending, so remember a failure to load (never one with data cached) to keep the error screen up meanwhile.
  const [failure, setFailure] = useState<unknown>(null);
  if (settings.isError && settings.data === undefined && failure !== settings.error) setFailure(settings.error);
  if (settings.data !== undefined && failure !== null) setFailure(null);

  // The window stays hidden while the settings arrive, so it never opens on this empty ground.
  useHoldReveal(settings.isPending && failure === null);
  if (settings.isPending && failure === null) return <div className="h-full bg-ground" aria-busy="true" />;
  return (
    <>
      {settings.data === undefined ? (
        <SettingsFailed error={failure} retry={settings.refetch} busy={settings.isFetching} />
      ) : !settings.data.firstRunDone ? (
        <FirstRun />
      ) : (
        <Shell />
      )}
      <Toasts />
      <SignInPrompt />
      <TrustDialog />
      <CloseGuard />
      {settings.data !== undefined && <WhatsNewOnLaunch firstRunDone={settings.data.firstRunDone} anonymousData={settings.data.anonymousData} />}
    </>
  );
}
