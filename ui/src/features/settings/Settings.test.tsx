import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { navigate, rememberInstance, routeSnapshot } from '../../state/route';
import { toastsSnapshot } from '../../state/toasts';
import { createMockBackend } from '../../ipc/mock';
import { openTab } from '../../test/tabs';
import { renderApp, sent } from '../../test/backend';
import { renderWithProviders } from '../../test/render';
import { Settings } from './Settings';

const failure = { category: 'game', code: 'internal', message: 'nope', fix: null, detail: null, params: {} };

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

/** Render with one command failing from the very first call, until `control.failing` is turned off. */
function renderFailing(command: string) {
  const backend = createMockBackend();
  const control = { failing: true };
  const result = renderWithProviders(<Settings />, {
    ipc: (cmd, args) => (cmd === command && control.failing ? Promise.reject(failure) : backend.handle(cmd, args)),
  });
  return { ...result, control };
}

const slider = () => screen.getByRole('slider', { name: 'Memory for new instances' });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it('switches language, saves preferences and opens the data folder', async () => {
  const { user, calls } = renderApp(<Settings />);
  const language = await screen.findByRole('combobox', { name: 'Language' });
  await user.selectOptions(language, 'es');
  expect(await screen.findByRole('heading', { name: 'Configuración' })).toBeInTheDocument();
  expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { language: 'es' } });

  await user.click(screen.getByRole('switch', { name: 'Minimizar mientras juegas' }));
  expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { minimizeOnPlay: false } });

  await user.click(screen.getByRole('button', { name: 'Abrir carpeta' }));
  expect(sent(calls, 'open_folder')).toEqual([{ target: { kind: 'data' } }]);
  expect(screen.getByText(/No es un producto oficial de Minecraft/)).toBeInTheDocument();
});

it('follows the computer language again when "same as this computer" is picked', async () => {
  const { user, calls } = renderApp(<Settings />);
  const language = await screen.findByRole('combobox', { name: 'Language' });
  await user.selectOptions(language, 'es');
  expect(await screen.findByRole('heading', { name: 'Configuración' })).toBeInTheDocument();

  await user.selectOptions(screen.getByRole('combobox', { name: 'Idioma' }), 'system');
  expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { language: null } }));
});

it('sends one save for a whole drag of the memory slider', async () => {
  const { calls } = renderApp(<Settings />);
  await openTab('Performance');
  await screen.findByRole('slider');
  fireEvent.change(slider(), { target: { value: '5120' } });
  fireEvent.change(slider(), { target: { value: '5632' } });
  fireEvent.change(slider(), { target: { value: '6144' } });
  // The thumb follows the drag at once even though nothing is sent yet.
  expect(slider()).toHaveValue('6144');
  expect(sent(calls, 'settings_set')).toHaveLength(0);

  await waitFor(() => expect(sent(calls, 'settings_set')).toHaveLength(1));
  expect(sent(calls, 'settings_set')[0]).toMatchObject({ settings: { defaultMemoryMb: 6144 } });
  await pause(600);
  expect(sent(calls, 'settings_set')).toHaveLength(1);
  expect(slider()).toHaveValue('6144');
});

it('saves a memory change that is still settling when the screen is left', async () => {
  const { calls, unmount } = renderApp(<Settings />);
  await openTab('Performance');
  await screen.findByRole('slider');
  fireEvent.change(slider(), { target: { value: '2048' } });
  unmount();
  await waitFor(() => expect(sent(calls, 'settings_set')).toHaveLength(1));
  expect(sent(calls, 'settings_set')[0]).toMatchObject({ settings: { defaultMemoryMb: 2048 } });
});

it('sends overlapping edits one after another so an older answer never wins', async () => {
  const { user, backend, calls } = renderApp(<Settings />);
  const save = intercept(backend, 'settings_set');
  const minimize = await screen.findByRole('switch', { name: 'Minimize while playing' });
  save.mode = 'hold';
  await user.click(minimize);
  await waitFor(() => expect(sent(calls, 'settings_set')).toHaveLength(1));

  // A second edit while the first is still being saved waits its turn and carries both changes.
  await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'es');
  expect(sent(calls, 'settings_set')).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'Configuración' })).toBeInTheDocument();

  save.mode = 'pass';
  save.release();
  await waitFor(() => expect(sent(calls, 'settings_set')).toHaveLength(2));
  expect(sent(calls, 'settings_set')[1]).toMatchObject({ settings: { minimizeOnPlay: false, language: 'es' } });
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Guardado'));
  expect(backend.state.settings).toMatchObject({ minimizeOnPlay: false, language: 'es' });
  expect(screen.getByRole('switch', { name: 'Minimizar mientras juegas' })).toHaveAttribute('aria-checked', 'false');
});

it('shows a failed save and puts the controls back to what is stored', async () => {
  const { user, backend } = renderApp(<Settings />);
  const save = intercept(backend, 'settings_set');
  const minimize = await screen.findByRole('switch', { name: 'Minimize while playing' });
  expect(minimize).toHaveAttribute('aria-checked', 'true');
  save.mode = 'fail';

  await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'es');
  await waitFor(() => expect(toastsSnapshot()).toHaveLength(1));
  expect(toastsSnapshot().at(0)?.error).toEqual(failure);
  expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Language' })).toHaveValue('system');
  expect(screen.getByRole('switch', { name: 'Minimize while playing' })).toHaveAttribute('aria-checked', 'true');
  expect(backend.state.settings).toMatchObject({ language: null, minimizeOnPlay: true });
  expect(screen.getByRole('status')).not.toHaveTextContent('Saved');
});

it('says when a save has gone through', async () => {
  const { user } = renderApp(<Settings />);
  await user.click(await screen.findByRole('switch', { name: 'Minimize while playing' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'));
});

it('offers to try again when the settings cannot be loaded', async () => {
  const { user, control } = renderFailing('settings_get');
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  control.failing = false;
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('combobox', { name: 'Language' })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('offers to try again when the app details cannot be loaded', async () => {
  const { user, control } = renderFailing('app_info');
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  control.failing = false;
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Version 0.1.0 · Developer build')).toBeInTheDocument();
});

it('opens the data folder once however often the button is pressed', async () => {
  const { user, backend, calls } = renderApp(<Settings />);
  const open = intercept(backend, 'open_folder');
  open.mode = 'hold';
  const button = await screen.findByRole('button', { name: 'Open folder' });
  await user.dblClick(button);
  expect(sent(calls, 'open_folder')).toHaveLength(1);
  open.release();
  // Once it has finished the button works again.
  await waitFor(() => expect(button).toBeEnabled());
  open.mode = 'pass';
  await user.click(button);
  expect(sent(calls, 'open_folder')).toHaveLength(2);
});

it('shows it when the data folder cannot be opened', async () => {
  const { user, backend } = renderApp(<Settings />);
  intercept(backend, 'open_folder').mode = 'fail';
  await user.click(await screen.findByRole('button', { name: 'Open folder' }));
  await waitFor(() => expect(toastsSnapshot()).toHaveLength(1));
});

it('shows the version, the data folder and the license, with links that open outside the app', async () => {
  const { user, calls } = renderApp(<Settings />);
  expect(await screen.findByText('C:/Users/player/AppData/Roaming/PerlandLauncher')).toBeVisible();
  await openTab('About');
  expect(screen.getByText('Version 0.1.0 · Developer build')).toBeVisible();
  expect(screen.getByText('Free software under the GNU General Public License v3.')).toBeVisible();
  // Updates have their own part; About makes no update claims.
  expect(within(screen.getByRole('tabpanel', { name: 'About' })).queryByText(/update/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/modrinth/i)).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Read the license' }));
  await waitFor(() => expect(sent(calls, 'plugin:opener|open_url')).toHaveLength(1));
  expect(sent(calls, 'plugin:opener|open_url')[0]).toMatchObject({ url: 'https://www.gnu.org/licenses/gpl-3.0.html' });
  await user.click(screen.getByRole('button', { name: 'Source code' }));
  await waitFor(() => expect(sent(calls, 'plugin:opener|open_url')).toHaveLength(2));
  expect(sent(calls, 'plugin:opener|open_url')[1]).toMatchObject({ url: 'https://github.com/PerlandDev/perland-launcher' });
});

it('links to the Discord server for help', async () => {
  const { user, calls } = renderApp(<Settings />);
  await openTab('Help');
  const help = screen.getByRole('tabpanel', { name: 'Help' });
  await user.click(within(help).getByRole('button', { name: 'Get help on Discord' }));
  await waitFor(() =>
    expect(sent(calls, 'plugin:opener|open_url')).toEqual([expect.objectContaining({ url: 'https://discord.gg/H8tSuSTxV7' })]),
  );
});

it('shows it when a link cannot be opened', async () => {
  const { user, backend } = renderApp(<Settings />);
  intercept(backend, 'plugin:opener|open_url').mode = 'fail';
  await openTab('About');
  await user.click(screen.getByRole('button', { name: 'Read the license' }));
  await waitFor(() => expect(toastsSnapshot()).toHaveLength(1));
});

it('labels a beta build in About', async () => {
  renderApp(<Settings />, { beta: true, offlineLocked: true });
  expect(await screen.findByText(/Version .* · Beta build/)).toBeInTheDocument();
});

it('goes back to Home', async () => {
  const { user } = renderApp(<Settings />);
  await user.click(await screen.findByRole('button', { name: 'Back' }));
  expect(routeSnapshot()).toEqual({ name: 'home', id: null });
});

it('keeps the way back while the settings fail to load', async () => {
  const { user } = renderFailing('settings_get');
  await user.click(await screen.findByRole('button', { name: 'Back' }));
  expect(routeSnapshot()).toEqual({ name: 'home', id: null });
});

it("the privacy switch records share or don't share, and shows ask as off", async () => {
  const { user, calls } = renderApp(<Settings />, { dataSharing: 'ask' });
  await openTab('Privacy');
  const privacy = screen.getByRole('tabpanel', { name: 'Privacy' });
  const share = within(privacy).getByRole('switch', { name: 'Share anonymous data' });
  expect(share).not.toBeChecked();
  expect(within(privacy).getByText(/They never say who you are\./)).toBeInTheDocument();
  await user.click(share);
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { anonymousData: 'share' } }));
  await waitFor(() => expect(share).toBeChecked());
  await user.click(share);
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { anonymousData: 'dontShare' } }));
  await waitFor(() => expect(share).not.toBeChecked());
});

it('links to the list of what is sent', async () => {
  const { user, calls } = renderApp(<Settings />);
  await openTab('Privacy');
  const privacy = screen.getByRole('tabpanel', { name: 'Privacy' });
  await user.click(within(privacy).getByRole('button', { name: 'What is sent' }));
  await waitFor(() =>
    expect(sent(calls, 'plugin:opener|open_url')).toEqual([
      expect.objectContaining({ url: 'https://github.com/PerlandDev/perland-launcher#what-the-launcher-sends' }),
    ]),
  );
});

/** The graphics card choice: three keys in a group named by its legend, described by its hint. */
const graphics = async () => {
  await openTab('Performance');
  return screen.getByRole('group', { name: 'Graphics card' });
};
const choices = (group: HTMLElement) => within(group).getAllByRole('radio');
const names = (group: HTMLElement) => choices(group).map((radio) => radio.closest('label')!.textContent);

it('chooses the graphics card from its keys and saves it', async () => {
  const { user, calls } = renderApp(<Settings />);
  const group = await graphics();
  expect(names(group)).toEqual(['Automatic', 'Dedicated (more performance)', 'Integrated (saves battery)']);
  expect(within(group).getByRole('radio', { name: 'Automatic' })).toBeChecked();
  expect(group).toHaveAccessibleDescription(
    'The graphics card Minecraft runs on. It applies the next time you start a game. Found: Intel(R) UHD Graphics 770, NVIDIA GeForce RTX 4060.',
  );
  await user.click(within(group).getByRole('radio', { name: 'Dedicated (more performance)' }));
  expect(within(group).getByRole('radio', { name: 'Dedicated (more performance)' })).toBeChecked();
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { graphicsCard: 'dedicated' } }));
  await user.click(within(group).getByRole('radio', { name: 'Integrated (saves battery)' }));
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { graphicsCard: 'integrated' } }));
});

it('locks the graphics card choice on a computer with one card', async () => {
  renderApp(<Settings />, { graphics: 'one' });
  const group = await graphics();
  for (const radio of choices(group)) expect(radio).toBeDisabled();
  expect(group).toHaveAccessibleDescription('This computer has only one graphics card. Found: NVIDIA GeForce RTX 4060.');
});

it('locks the graphics card choice where the system decides', async () => {
  renderApp(<Settings />, { graphics: 'unsupported' });
  const group = await graphics();
  for (const radio of choices(group)) expect(radio).toBeDisabled();
  expect(group).toHaveAccessibleDescription('On this computer, the system chooses the graphics card.');
});

it('names the graphics card choices by what they do when no card is integrated', async () => {
  renderApp(<Settings />, { graphics: 'dedicated' });
  const group = await graphics();
  for (const radio of choices(group)) expect(radio).toBeEnabled();
  expect(names(group)).toEqual(['Automatic', 'More performance', 'Less power']);
});

it('keeps the graphics card choice open when the cards could not be read', async () => {
  renderApp(<Settings />, { graphics: 'unknown' });
  const group = await graphics();
  for (const radio of choices(group)) expect(radio).toBeEnabled();
  expect(group).toHaveAccessibleDescription('The graphics card Minecraft runs on. It applies the next time you start a game.');
});

it('offers the graphics card in Spanish', async () => {
  const { default: i18n } = await import('../../i18n');
  await i18n.changeLanguage('es');
  try {
    renderApp(<Settings />);
    await openTab('Rendimiento');
    const group = screen.getByRole('group', { name: 'Tarjeta gráfica' });
    expect(names(group)).toEqual(['Automática', 'Dedicada (más rendimiento)', 'Integrada (ahorra batería)']);
    expect(group).toHaveAccessibleDescription(
      'La tarjeta gráfica con la que corre Minecraft. Se aplica la próxima vez que inicies un juego. Detectadas: Intel(R) UHD Graphics 770, NVIDIA GeForce RTX 4060.',
    );
  } finally {
    await i18n.changeLanguage('en');
  }
});

it('shows one part at a time under its tab, Personalize one row of General', async () => {
  const { user } = renderApp(<Settings />);
  const general = await screen.findByRole('tabpanel', { name: 'General' });
  expect(within(general).getByText('Language, appearance and data folder.')).toBeVisible();
  expect(within(general).getByRole('combobox', { name: 'Language' })).toBeVisible();
  expect(within(general).getByText('Themes, colours, the font, icons and transitions are in Personalize.')).toBeInTheDocument();
  expect(screen.queryByRole('slider', { name: 'Memory for new instances' })).toBeNull();
  await openTab('Performance');
  expect(screen.getByRole('tabpanel', { name: 'Performance' })).toContainElement(screen.getByRole('slider', { name: 'Memory for new instances' }));
  await openTab('General');
  await user.click(within(general).getByRole('button', { name: 'Personalize' }));
  expect(routeSnapshot()).toEqual({ name: 'personalize' });
});

it('shows the whole data folder, wrapping instead of cutting it off', async () => {
  renderApp(<Settings />);
  const path = await screen.findByText(/PerlandLauncher$/);
  expect(path).not.toHaveClass('truncate');
  expect(path).toHaveClass('break-all');
});

it("points from the memory for new instances to the last instance's own", async () => {
  navigate({ name: 'home', id: 'creative-flat' });
  const { user } = renderApp(<Settings />);
  await openTab('Performance');
  await screen.findByRole('slider', { name: 'Memory for new instances' });
  expect(screen.getByText(/Each instance can have its own amount\./)).toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: 'Change it for Creative Flat' }));
  expect(routeSnapshot()).toEqual({ name: 'instanceSettings', id: 'creative-flat', focus: 'memory' });
});

it("shows the instance's own icon on the key: its picture, else the plate the rail draws", async () => {
  // Sky Islands' pack brings a picture.
  navigate({ name: 'home', id: 'sky-islands' });
  renderApp(<Settings />);
  await openTab('Performance');
  const sky = await screen.findByRole('button', { name: 'Change it for Sky Islands' });
  await waitFor(() => expect(sky.querySelector('img')).not.toBeNull());
  cleanup();
  // Creative Flat has none, so it wears its generated plate.
  navigate({ name: 'home', id: 'creative-flat' });
  renderApp(<Settings />);
  await openTab('Performance');
  const flat = await screen.findByRole('button', { name: 'Change it for Creative Flat' });
  expect(flat.querySelector('svg[viewBox="0 0 40 40"]')).not.toBeNull();
});

it('leaves the instance link out when no instance was opened, or the last one is gone', async () => {
  renderApp(<Settings />);
  await openTab('Performance');
  await screen.findByRole('slider', { name: 'Memory for new instances' });
  expect(screen.getByText(/Each instance can have its own amount\./)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Change it for/ })).toBeNull();
  cleanup();
  // A damaged instance has no settings to open, and a deleted one is not listed at all.
  for (const id of ['old-pack', 'deleted-one']) {
    rememberInstance(id);
    renderApp(<Settings />);
    await openTab('Performance');
    await screen.findByRole('slider', { name: 'Memory for new instances' });
    await pause(20);
    expect(screen.queryByRole('button', { name: /Change it for/ })).toBeNull();
    cleanup();
  }
});

it('offers the pointers in Spanish', async () => {
  navigate({ name: 'home', id: 'asalith-fields' });
  const { user } = renderApp(<Settings />);
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Language' }), 'es');
  expect(await screen.findByRole('button', { name: 'Personalizar' })).toBeInTheDocument();
  await openTab('Rendimiento');
  expect(screen.getByText(/Cada instancia puede tener su propia cantidad\./)).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Cámbiala para Asalith Fields' })).toBeInTheDocument();
});

it("names its tabs by short names, Updates for the launcher's updates", async () => {
  renderApp(<Settings />);
  const tabs = within(await screen.findByRole('tablist', { name: 'Settings' }));
  expect(tabs.getAllByRole('tab').map((b) => b.textContent)).toEqual(['General', 'Performance', 'Updates', 'Help', 'Privacy', 'About']);
});

it("turns the launcher's animations off from Performance, whatever the system asks", async () => {
  const { user, calls } = renderApp(<Settings />);
  await openTab('Performance');
  const animations = await screen.findByRole('switch', { name: 'Animations' });
  expect(animations).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByText(/Turn them off if your computer runs slow/)).toBeInTheDocument();
  await user.click(animations);
  expect(document.documentElement).toHaveAttribute('data-motion', 'reduced');
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { motion: 'reduced' } }));
  await user.click(screen.getByRole('switch', { name: 'Animations' }));
  expect(document.documentElement).not.toHaveAttribute('data-motion');
});
