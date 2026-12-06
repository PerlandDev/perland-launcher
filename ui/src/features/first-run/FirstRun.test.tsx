import fr from '../../i18n/fr.json';
import { act, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { routeSnapshot } from '../../state/route';
import { renderApp, sent } from '../../test/backend';
import App from '../../App';
import { FirstRun } from './FirstRun';

const failure = { category: 'storage', code: 'disk_io', message: 'nope', fix: null, detail: null, params: {} };
const diskIo = "Couldn't read or write a launcher file.";
const rule = 'Player names must be 3–16 letters, numbers or underscores.';

/** Intercept one backend command: `hold` parks it until `release`, `fail` rejects it. */
function intercept(backend: ReturnType<typeof renderApp>['backend'], command: string) {
  const handle = backend.handle;
  const control = { mode: 'pass' as 'pass' | 'hold' | 'fail', release: () => {} };
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => {
    if (cmd !== command || control.mode === 'pass') return handle(cmd, args);
    if (control.mode === 'fail') return Promise.reject(failure);
    return new Promise((resolve) => (control.release = () => resolve(handle(cmd, args))));
  });
  return control;
}

/** Answer the anonymous-data step (in either language); `dontShare` unless a test cares. */
async function passSharing(user: ReturnType<typeof renderApp>['user'], answer: 'share' | 'dontShare' = 'dontShare') {
  const name = answer === 'share' ? /^(Share anonymous data|Compartir datos anónimos)$/ : /^(Don't share|No compartir)$/;
  await user.click(await screen.findByRole('button', { name }));
}

it('walks a new player from welcome to their first instance', async () => {
  const { user, calls } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'Español' }));
  await passSharing(user);
  expect(await screen.findByRole('heading', { name: '¿Quién va a jugar?' })).toBeInTheDocument();
  await user.type(screen.getByRole('textbox', { name: 'Nombre de jugador' }), 'Steve');
  await user.click(screen.getByRole('button', { name: 'Continuar' }));
  expect(sent(calls, 'account_add_offline')).toEqual([{ name: 'Steve' }]);
  expect(await screen.findByRole('heading', { name: 'Tu primera instancia' })).toBeInTheDocument();
  const finish = await screen.findByRole('button', { name: 'A jugar' });
  await vi.waitFor(() => expect(finish).toBeEnabled()); // the version list has loaded
  await user.click(finish);
  await vi.waitFor(() => expect(routeSnapshot()).toMatchObject({ name: 'home', id: 'minecraft-26-3' }));
  expect(sent(calls, 'instance_create')).toEqual([{ request: { name: 'Minecraft 26.3', minecraft: '26.3', loader: null } }]);
  expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { firstRunDone: true, language: 'es' } });
});

it('offers every language, each in its own name, and switches to the one picked', async () => {
  const { user } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  for (const name of ['English', 'Español', 'Català', 'Français', 'Deutsch', 'Italiano', 'Português', 'Русский']) {
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  }
  await user.click(screen.getByRole('button', { name: 'Français' }));
  expect(await screen.findByRole('button', { name: fr.dataSharing.dontShare })).toBeInTheDocument();
});

it('asks a beta build to sign in with Microsoft, with no name field', async () => {
  const { user } = renderApp(<FirstRun />, { firstRun: true, beta: true, offlineLocked: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  expect(await screen.findByRole('button', { name: 'Sign in with Microsoft' })).toBeInTheDocument();
  expect(screen.getByText('You need a Microsoft account that owns Minecraft: Java Edition.')).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
});

it('offers Microsoft sign-in first, then the offline name, when offline accounts are allowed', async () => {
  const { user } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  const microsoft = await screen.findByRole('button', { name: 'Sign in with Microsoft' });
  const offline = screen.getByRole('region', { name: 'Or play offline' });
  const name = within(offline).getByRole('textbox', { name: 'Player name' });
  expect(microsoft.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Microsoft's is the step's one lit key: the offline Continue stays raised.
  expect(microsoft).toHaveClass('btn-primary');
  expect(within(offline).getByRole('button', { name: 'Continue' })).not.toHaveClass('btn-primary');
  // Skip is only for a build without offline accounts: here the name is the way on without Microsoft.
  expect(screen.queryByRole('button', { name: 'Skip for now' })).not.toBeInTheDocument();
});

it('goes on to the first instance after a Microsoft sign-in when offline accounts are allowed too', async () => {
  const { user, calls } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'Español' }));
  await passSharing(user);
  await user.click(await screen.findByRole('button', { name: 'Iniciar sesión con Microsoft' }));
  expect(await screen.findByRole('heading', { name: 'Tu primera instancia' }, { timeout: 4000 })).toBeInTheDocument();
  expect(sent(calls, 'account_sign_in_microsoft')).toEqual([{ language: 'es' }]);
  expect(sent(calls, 'account_add_offline')).toHaveLength(0);
});

it('lets a beta build skip the sign-in to the first instance', async () => {
  const { user, calls } = renderApp(<FirstRun />, { firstRun: true, beta: true, offlineLocked: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  await user.click(await screen.findByRole('button', { name: 'Skip for now' }));
  expect(await screen.findByRole('heading', { name: 'Your first instance' })).toBeInTheDocument();
  expect(sent(calls, 'account_sign_in_microsoft')).toHaveLength(0);
});

it('goes on to the first instance once the Microsoft sign-in is done', async () => {
  const { user, calls } = renderApp(<FirstRun />, { firstRun: true, beta: true, offlineLocked: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  await user.click(await screen.findByRole('button', { name: 'Sign in with Microsoft' }));
  expect(await screen.findByRole('heading', { name: 'Your first instance' }, { timeout: 4000 })).toBeInTheDocument();
  expect(sent(calls, 'account_sign_in_microsoft')).toEqual([{ language: 'en' }]);
});

it('does not suggest the game itself is free', async () => {
  renderApp(<FirstRun />, { firstRun: true });
  expect(await screen.findByText('A free launcher for Minecraft, ready in a few clicks.')).toBeInTheDocument();
});

it('leaves focus alone on the first screen and moves it to each new step heading', async () => {
  const { user } = renderApp(<FirstRun />, { firstRun: true });
  const start = await screen.findByRole('button', { name: "Let's go" });
  expect(document.body).toHaveFocus();
  await user.click(start);
  expect(screen.getByRole('heading', { name: 'Pick your language' })).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'English' }));
  expect(await screen.findByRole('heading', { name: 'Help us make Perland better?' })).toHaveFocus();
  await passSharing(user);
  expect(await screen.findByRole('heading', { name: "Who's playing?" })).toHaveFocus();
});

it('announces an invalid name by moving focus to the field and sends nothing', async () => {
  const { user, calls } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  const input = await screen.findByRole('textbox', { name: 'Player name' });
  await user.type(input, 'no spaces!');
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  expect(input).toHaveFocus();
  expect(input).toHaveAccessibleDescription(rule);
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(sent(calls, 'account_add_offline')).toHaveLength(0);
});

it('says why a failed add failed, then sends one add for a double click on Continue', async () => {
  const { user, calls, backend } = renderApp(<FirstRun />, { firstRun: true });
  const add = intercept(backend, 'account_add_offline');
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  await user.type(await screen.findByRole('textbox', { name: 'Player name' }), 'Notch');
  add.mode = 'fail';
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(diskIo);
  expect(screen.getByRole('heading', { name: "Who's playing?" })).toBeInTheDocument();

  add.mode = 'hold';
  await user.dblClick(screen.getByRole('button', { name: 'Continue' }));
  expect(sent(calls, 'account_add_offline')).toHaveLength(2); // the failed one, then a single retry
  await act(async () => add.release());
  expect(await screen.findByRole('heading', { name: 'Your first instance' })).toBeInTheDocument();
});

it('shows neither form nor locked copy while it is unknown whether offline accounts are allowed', async () => {
  const { user, backend, qc } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  const info = intercept(backend, 'app_info');
  info.mode = 'hold';
  act(() => {
    void qc.resetQueries({ queryKey: ['appInfo'] }); // parked, so the answer never arrives
  });
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  expect(await screen.findByRole('heading', { name: "Who's playing?" })).toBeInTheDocument();
  expect(screen.getByText('Loading…')).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sign in with Microsoft' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Skip for now' })).not.toBeInTheDocument();
});

it('offers Try again when the build info fails to load', async () => {
  const { user, backend, qc } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  const info = intercept(backend, 'app_info');
  info.mode = 'fail';
  await act(async () => qc.resetQueries({ queryKey: ['appInfo'] }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  expect(await screen.findByRole('alert')).toHaveTextContent(diskIo);
  expect(screen.queryByRole('button', { name: 'Sign in with Microsoft' })).not.toBeInTheDocument();
  info.mode = 'pass';
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('textbox', { name: 'Player name' })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('never creates a second instance when saving the settings has to be retried', async () => {
  const { user, calls, backend } = renderApp(<FirstRun />, { firstRun: true, release: true, offlineLocked: true });
  const save = intercept(backend, 'settings_set');
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  await user.click(await screen.findByRole('button', { name: 'Skip for now' }));
  const finish = await screen.findByRole('button', { name: 'Start playing' });
  await vi.waitFor(() => expect(finish).toBeEnabled());

  save.mode = 'fail';
  await user.click(finish);
  expect(await screen.findByRole('alert')).toHaveTextContent(diskIo);
  expect(routeSnapshot()).not.toMatchObject({ name: 'home', id: 'minecraft-26-3' });

  save.mode = 'pass';
  await user.click(screen.getByRole('button', { name: 'Start playing' }));
  await waitFor(() => expect(routeSnapshot()).toMatchObject({ name: 'home', id: 'minecraft-26-3' }));
  expect(sent(calls, 'instance_create')).toHaveLength(1);
  expect(sent(calls, 'settings_set')).toHaveLength(3); // the answer, the failed finish, the retry
});

it('sends one create for a double click on the finish button and keeps its focus', async () => {
  const { user, calls, backend } = renderApp(<FirstRun />, { firstRun: true, release: true, offlineLocked: true });
  const create = intercept(backend, 'instance_create');
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  await user.click(await screen.findByRole('button', { name: 'Skip for now' }));
  const finish = await screen.findByRole('button', { name: 'Start playing' });
  await vi.waitFor(() => expect(finish).toBeEnabled());
  create.mode = 'hold';
  finish.focus();
  await user.dblClick(finish);
  expect(sent(calls, 'instance_create')).toHaveLength(1);
  expect(finish).toHaveFocus();
  await act(async () => create.release());
  await waitFor(() => expect(routeSnapshot()).toMatchObject({ name: 'home' }));
});

it('says which language is selected', async () => {
  const { user } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Español' })).toHaveAttribute('aria-pressed', 'false');
});

it('offers Try again on the instance step when the version list fails, without picking a version', async () => {
  const { user, backend, qc } = renderApp(<FirstRun />, { firstRun: true, release: true, offlineLocked: true });
  const versions = intercept(backend, 'catalog_minecraft');
  versions.mode = 'fail';
  await act(async () => qc.resetQueries({ queryKey: ['catalog', 'minecraft'] }));
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  await user.click(await screen.findByRole('button', { name: 'Skip for now' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(diskIo);
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Start playing' })).toBeDisabled();

  versions.mode = 'pass';
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Start playing' })).toBeEnabled());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('shows one error card, not two, when the version list fails while picking a version', async () => {
  const { user, backend, qc } = renderApp(<FirstRun />, { firstRun: true, release: true, offlineLocked: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  await passSharing(user);
  await user.click(await screen.findByRole('button', { name: 'Skip for now' }));
  await user.click(await screen.findByRole('button', { name: 'Pick a version' }));
  intercept(backend, 'catalog_minecraft').mode = 'fail';
  await act(async () => qc.resetQueries({ queryKey: ['catalog', 'minecraft'] }));
  expect(await screen.findByRole('alert')).toHaveTextContent(diskIo);
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
});

it('shows the chosen language pressed, not lit', async () => {
  const { user } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  const english = screen.getByRole('button', { name: 'English' });
  const spanish = screen.getByRole('button', { name: 'Español' });
  expect(english).toHaveAttribute('data-pressed', 'true');
  expect(spanish).toHaveAttribute('data-pressed', 'false');
  expect(english).not.toHaveClass('btn-primary');
  expect(spanish).not.toHaveClass('btn-primary');
});

/** Walk a release build (no account step to fill in) to step 3, in Spanish. */
async function toInstanceStep(rendered: ReturnType<typeof renderApp>) {
  const { user } = rendered;
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'Español' }));
  await passSharing(user);
  await user.click(await screen.findByRole('button', { name: 'Omitir por ahora' }));
  return screen.findByRole('button', { name: 'Explorar modpacks' });
}

it('finishes first run for a community modpack without creating an instance', async () => {
  const rendered = renderApp(<FirstRun />, { firstRun: true, release: true, offlineLocked: true });
  const { user, calls } = rendered;
  const browse = await toInstanceStep(rendered);
  expect(browse).toBeEnabled();
  await user.click(browse);
  await vi.waitFor(() => expect(routeSnapshot()).toEqual({ name: 'browse', kind: 'modpack' }));
  expect(sent(calls, 'instance_create')).toHaveLength(0);
  expect(sent(calls, 'settings_set')).toHaveLength(2);
  expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { firstRunDone: true, language: 'es' } });
});

it('saves the settings once for a double click on Browse modpacks', async () => {
  const rendered = renderApp(<FirstRun />, { firstRun: true, release: true, offlineLocked: true });
  const { user, calls, backend } = rendered;
  const save = intercept(backend, 'settings_set');
  const browse = await toInstanceStep(rendered);
  save.mode = 'hold';
  await user.dblClick(browse);
  expect(sent(calls, 'settings_set')).toHaveLength(2); // the answer, then one finish
  await act(async () => save.release());
  await waitFor(() => expect(routeSnapshot()).toEqual({ name: 'browse', kind: 'modpack' }));
  expect(sent(calls, 'instance_create')).toHaveLength(0);
});

it('keeps first run open and shows why when saving fails on the way to Browse', async () => {
  const rendered = renderApp(<FirstRun />, { firstRun: true, release: true, offlineLocked: true });
  const { user, calls, backend } = rendered;
  const save = intercept(backend, 'settings_set');
  const browse = await toInstanceStep(rendered);
  save.mode = 'fail';
  await user.click(browse);
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer o escribir un archivo del launcher.');
  expect(routeSnapshot()).not.toMatchObject({ name: 'browse' });
  save.mode = 'pass';
  await user.click(screen.getByRole('button', { name: 'Explorar modpacks' }));
  await waitFor(() => expect(routeSnapshot()).toEqual({ name: 'browse', kind: 'modpack' }));
  expect(sent(calls, 'settings_set')).toHaveLength(3);
});

it('opens Browse in the app shell once first run is done', async () => {
  const rendered = renderApp(<App />, { firstRun: true, release: true, offlineLocked: true });
  const browse = await toInstanceStep(rendered);
  await rendered.user.click(browse);
  expect(await screen.findByRole('heading', { name: 'Mods y más' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Modpacks' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByRole('heading', { name: 'Tu primera instancia' })).not.toBeInTheDocument();
});

const lastSave = (calls: [string, unknown][]) => sent(calls, 'settings_set').at(-1);

it('asks about anonymous data right after the language, and saves the answer at once', async () => {
  const { user, calls } = renderApp(<FirstRun />, { firstRun: true });
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  expect(await screen.findByRole('heading', { name: 'Help us make Perland better?' })).toBeInTheDocument();
  expect(screen.getByText('Step 3 of 5')).toBeInTheDocument();
  expect(sent(calls, 'settings_set')).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Share anonymous data' }));
  expect(await screen.findByRole('heading', { name: "Who's playing?" })).toBeInTheDocument();
  expect(sent(calls, 'settings_set')).toEqual([{ settings: expect.objectContaining({ anonymousData: 'share', firstRunDone: false }) }]);
});

it.each([['finishes with the newest Minecraft', 'Start playing'], ['browses modpacks', 'Browse modpacks']])(
  'keeps the answer through to the end when it %s',
  async (_name, label) => {
    const { user, calls } = renderApp(<FirstRun />, { firstRun: true, release: true, offlineLocked: true });
    await user.click(await screen.findByRole('button', { name: "Let's go" }));
    await user.click(screen.getByRole('button', { name: 'English' }));
    await passSharing(user, 'share');
    await user.click(await screen.findByRole('button', { name: 'Skip for now' }));
    const end = await screen.findByRole('button', { name: label });
    await vi.waitFor(() => expect(end).toBeEnabled());
    await user.click(end);
    await vi.waitFor(() => expect(routeSnapshot().name).not.toBe('firstRun'));
    expect(lastSave(calls)).toMatchObject({ settings: { firstRunDone: true, anonymousData: 'share' } });
  },
);

it('stays on the question and shows why when saving the answer fails', async () => {
  const { user, backend } = renderApp(<FirstRun />, { firstRun: true });
  const save = intercept(backend, 'settings_set');
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  save.mode = 'fail';
  await user.click(await screen.findByRole('button', { name: 'Share anonymous data' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(diskIo);
  expect(screen.getByRole('heading', { name: 'Help us make Perland better?' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: "Who's playing?" })).not.toBeInTheDocument();
});

it('saves one answer for a double click', async () => {
  const { user, calls, backend } = renderApp(<FirstRun />, { firstRun: true });
  const save = intercept(backend, 'settings_set');
  await user.click(await screen.findByRole('button', { name: "Let's go" }));
  await user.click(screen.getByRole('button', { name: 'English' }));
  save.mode = 'hold';
  await user.dblClick(await screen.findByRole('button', { name: 'Share anonymous data' }));
  expect(sent(calls, 'settings_set')).toHaveLength(1);
  await act(async () => save.release());
  expect(await screen.findByRole('heading', { name: "Who's playing?" })).toBeInTheDocument();
});

it('no longer mentions anonymous data on the welcome screen', async () => {
  renderApp(<FirstRun />, { firstRun: true });
  await screen.findByRole('button', { name: "Let's go" });
  expect(screen.queryByText(/anonymous/i)).not.toBeInTheDocument();
});
