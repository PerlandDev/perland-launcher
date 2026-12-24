import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { toastsSnapshot } from '../../state/toasts';
import { resetAppearance } from '../../state/appearance';
import { resetPersonalizeSeen } from '../../state/personalizeSeen';
import { navigate, routeSnapshot } from '../../state/route';
import { renderApp, sent } from '../../test/backend';
import { Personalize } from './Personalize';
import { TitleBar } from '../titlebar/TitleBar';
import { Settings } from '../settings/Settings';
import { BACKGROUNDS, BUTTONS, buttonsFor } from '../../state/customRoom';
import { afterEach } from 'vitest';
import { forceSeason } from '../season/season';

afterEach(() => {
  resetAppearance();
  resetPersonalizeSeen();
});

const open = () => renderApp(<Personalize />);

it('offers every theme, the new ones tagged, and puts one on at once', async () => {
  const { user, calls } = open();
  const rooms = await screen.findByRole('radiogroup', { name: 'Themes' });
  for (const name of ['Laminate', 'Stone', 'Night', 'Forest']) expect(within(rooms).getByRole('radio', { name })).toBeInTheDocument();
  for (const name of ['Nether', 'End', 'Cherry']) expect(within(rooms).getByRole('radio', { name: `${name} New` })).toBeInTheDocument();
  expect(within(rooms).getByRole('radio', { name: 'Laminate' })).toBeChecked();

  await user.click(within(rooms).getByRole('radio', { name: 'Cherry New' }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'cherry');
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { theme: 'cherry' } }));
});

it('offers no button colour of its own: Customize theme holds the colours', async () => {
  open();
  await screen.findByRole('radiogroup', { name: 'Themes' });
  expect(screen.queryByRole('radiogroup', { name: 'Button colour' })).toBeNull();
  expect(screen.queryByText(/The colour of Play and the buttons that act/)).toBeNull();
});

it('offers your colours only on your own room', async () => {
  const { user } = open();
  const rooms = await screen.findByRole('radiogroup', { name: 'Themes' });
  expect(screen.queryByRole('region', { name: 'Your colours' })).toBeNull();

  // Your own theme is not one of the made ones: a button below them makes it.
  expect(within(rooms).queryByRole('radio', { name: /Your/ })).toBeNull();
  const customize = screen.getByRole('button', { name: /^Customize theme/ });
  expect(customize).toHaveAttribute('aria-pressed', 'false');
  await user.click(customize);
  expect(customize).toHaveAttribute('aria-pressed', 'true');
  expect(document.documentElement).toHaveAttribute('data-theme', 'custom');
  expect(await screen.findByRole('region', { name: 'Your colours' })).toBeInTheDocument();

  // Picking a made theme again leaves your own.
  await user.click(within(rooms).getByRole('radio', { name: 'Stone' }));
  expect(customize).toHaveAttribute('aria-pressed', 'false');
  expect(screen.queryByRole('region', { name: 'Your colours' })).toBeNull();
});

it('makes your theme from a background and buttons picked from palettes, and saves them', async () => {
  const { user, calls } = open();
  await user.click(await screen.findByRole('button', { name: /^Customize theme/ }));
  const own = await screen.findByRole('region', { name: 'Your colours' });
  const backgrounds = within(own).getByRole('radiogroup', { name: 'Background' });
  const buttons = within(own).getByRole('radiogroup', { name: 'Buttons' });
  // The room starts from the default, which both palettes hold.
  expect(within(backgrounds).getByRole('radio', { name: 'Slate, dark' })).toBeChecked();
  expect(within(buttons).getByRole('radio', { name: 'Magenta, bold' })).toBeChecked();
  // No free colour field: only colours that read are offered.
  expect(within(own).queryByRole('textbox')).toBeNull();

  const lava = BACKGROUNDS.find((s) => s.hue === 'orange' && s.tone === 'veryDark')!;
  await user.click(within(backgrounds).getByRole('radio', { name: 'Orange, very dark' }));
  await waitFor(() => expect(document.documentElement.style.getPropertyValue('--color-ground')).toBe(lava.value));
  const sky = BUTTONS.find((s) => s.hue === 'sky' && s.tone === 'light')!;
  await user.click(within(buttons).getByRole('radio', { name: 'Sky, light' }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'custom');
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { theme: 'custom', customRoom: { background: lava.value, buttons: sky.value } } }));
});

it('offers only the buttons that read on the chosen background', async () => {
  const { user } = open();
  await user.click(await screen.findByRole('button', { name: /^Customize theme/ }));
  const own = await screen.findByRole('region', { name: 'Your colours' });
  for (const background of [BACKGROUNDS[0]!, BACKGROUNDS.at(-1)!]) {
    await user.click(within(within(own).getByRole('radiogroup', { name: 'Background' })).getAllByRole('radio')[BACKGROUNDS.indexOf(background)]!);
    const offered = within(within(own).getByRole('radiogroup', { name: 'Buttons' })).getAllByRole('radio');
    expect(offered).toHaveLength(buttonsFor(background.value).length);
    // One of them is always chosen: picking a background never leaves buttons that would not read.
    expect(offered.filter((radio) => (radio as HTMLInputElement).checked)).toHaveLength(1);
  }
});

it('keeps the text font, instance icons and transitions', async () => {
  const { user, calls } = open();
  const font = await screen.findByRole('group', { name: 'Text font' });
  expect(within(font).getByRole('radio', { name: 'Easy to read' })).toBeChecked();
  await user.click(within(font).getByRole('radio', { name: "This computer's" }));
  expect(document.documentElement).toHaveAttribute('data-font', 'system');
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { font: 'system' } }));

  const icons = screen.getByRole('group', { name: 'Instance icons' });
  expect(within(icons).getByRole('radio', { name: 'Square' })).toBeChecked();
  await user.click(within(icons).getByRole('radio', { name: 'Round' }));
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { iconShape: 'round' } }));

  const screens = screen.getByRole('group', { name: 'Screen transitions' });
  expect(within(screens).getAllByRole('radio').map((r) => r.parentElement?.textContent)).toEqual(['Smooth', 'Arcade', 'Off']);
  await user.click(within(screens).getByRole('radio', { name: 'Arcade' }));
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { transitions: 'stepped' } }));
});

it('offers transparency, off by default, named so it needs no line under it, and puts it on at once', async () => {
  const { user, calls } = open();
  const glass = await screen.findByRole('group', { name: 'Transparency' });
  expect(within(glass).getAllByRole('radio').map((r) => r.parentElement?.textContent)).toEqual(['Off', 'On']);
  expect(within(glass).getByRole('radio', { name: 'Off' })).toBeChecked();
  expect(screen.queryByText('Transparency effects.')).toBeNull();
  expect(document.documentElement).not.toHaveAttribute('data-glass');
  await user.click(within(glass).getByRole('radio', { name: 'On' }));
  expect(document.documentElement).toHaveAttribute('data-glass');
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { glass: true } }));
});

it('grows with the window like the Profile, the preview beside the choices once there is room', async () => {
  open();
  const themes = await screen.findByRole('radiogroup', { name: 'Themes' });
  const title = screen.getByRole('heading', { name: 'Personalize', level: 1 });
  expect(title.closest('header')).toHaveClass('max-w-[97rem]');
  const preview = screen.getByRole('img', { name: 'This is how your launcher looks now.' }).closest('.launcher-preview')!;
  const choices = themes.closest('.personalize-choices')!;
  // Two columns of one grid.
  expect(preview.parentElement).toBe(choices.parentElement);
  expect(preview.parentElement).toHaveClass('personalize');
});

it('shows the whole launcher in miniature, on Home, as a picture nobody can press', async () => {
  const { user } = open();
  const preview = await screen.findByRole('img', { name: 'This is how your launcher looks now.' });
  const mini = within(preview);
  // The real parts: the title bar, the rail with the instance on it chosen, and that instance's Home.
  expect(await mini.findByText('Perland Launcher')).toBeInTheDocument();
  await waitFor(() => expect(mini.getAllByText('Asalith Fields').length).toBeGreaterThan(0));
  expect(preview.querySelector('.rail [aria-current="page"]')).not.toBeNull();
  expect(preview.querySelector('header [aria-current="page"]')).toBeNull();
  expect(preview.querySelector('.play')).not.toBeNull();
  // Inert and hidden, so Play, the menus and the rail are met once: the launcher's own.
  const inner = preview.firstElementChild!;
  expect(inner).toHaveAttribute('inert');
  expect(inner).toHaveAttribute('aria-hidden', 'true');
  expect(screen.queryByRole('button', { name: /^Play/ })).toBeNull();
  // It follows the choices: round icons in the rail, glass behind the bars.
  await user.click(within(screen.getByRole('group', { name: 'Instance icons' })).getByRole('radio', { name: 'Round' }));
  await waitFor(() => expect(preview.querySelector('.rail')).toHaveAttribute('data-icon-shape', 'round'));
  await user.click(within(screen.getByRole('group', { name: 'Transparency' })).getByRole('radio', { name: 'On' }));
  await waitFor(() => expect(preview.querySelector('[data-backdrop="home"]')).not.toBeNull());
});

it('puts the stored room back when saving it fails', async () => {
  const { user, backend } = open();
  const handle = backend.handle;
  const failure = { category: 'game', code: 'internal', message: 'nope', fix: null, detail: null, params: {} };
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => (cmd === 'settings_set' ? Promise.reject(failure) : handle(cmd, args)));
  await user.click(within(await screen.findByRole('radiogroup', { name: 'Themes' })).getByRole('radio', { name: 'Nether New' }));
  await waitFor(() => expect(toastsSnapshot()).toHaveLength(1));
  await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'laminate'));
  expect(screen.getByRole('radio', { name: 'Laminate' })).toBeChecked();
});

it('is opened by the brush in the title bar', async () => {
  const { user } = renderApp(<TitleBar />);
  const brush = await screen.findByRole('button', { name: 'Personalize' });
  expect(brush).not.toHaveAttribute('aria-current');
  await user.click(brush);
  expect(routeSnapshot()).toEqual({ name: 'personalize' });
  expect(await screen.findByRole('button', { name: 'Personalize' })).toHaveAttribute('aria-current', 'page');
});

it('is pointed to from Settings by one quiet line, not a section', async () => {
  navigate({ name: 'settings' });
  const { user } = renderApp(<Settings />);
  await screen.findByRole('tabpanel', { name: 'General' });
  expect(screen.queryByRole('tab', { name: 'Appearance' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'Appearance' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Personalize' }));
  expect(routeSnapshot()).toEqual({ name: 'personalize' });
});

it('sends a player looking for the language to Settings', async () => {
  const { user } = open();
  expect(await screen.findByText('Looking for the language?')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Change it in Settings' }));
  expect(routeSnapshot()).toEqual({ name: 'settings' });
});

it('takes the new mark off the brush once it is open', async () => {
  renderApp(<TitleBar />);
  const brush = await screen.findByRole('button', { name: 'Personalize' });
  await waitFor(() => expect(brush).toHaveAccessibleDescription('New'));
  cleanup();
  renderApp(
    <>
      <TitleBar />
      <Personalize />
    </>,
  );
  await screen.findByRole('radiogroup', { name: 'Themes' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Personalize' })).not.toHaveAccessibleDescription());
  expect(screen.getByRole('button', { name: 'Personalize' }).querySelector('.tb-new')).toBeNull();
});

it('offers scanlines, on by default, and takes them off at once', async () => {
  const { user, calls } = open();
  const lines = await screen.findByRole('group', { name: 'Scanlines' });
  expect(within(lines).getByRole('radio', { name: 'On' })).toBeChecked();
  expect(document.documentElement).not.toHaveAttribute('data-scanlines');
  await user.click(within(lines).getByRole('radio', { name: 'Off' }));
  expect(document.documentElement).toHaveAttribute('data-scanlines', 'off');
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { scanlines: false } }));
});

it('hides the seasonal decorations the rest of the year', async () => {
  open();
  await screen.findByRole('group', { name: 'Transparency' });
  expect(screen.queryByRole('group', { name: 'Seasonal decorations' })).toBeNull();
});

it('offers the seasonal decorations in their season, on by default, and says when they show', async () => {
  forceSeason('christmas');
  const { user, calls } = open();
  const seasonal = await screen.findByRole('group', { name: 'Seasonal decorations' });
  expect(within(seasonal).getByRole('radio', { name: 'On' })).toBeChecked();
  expect(within(seasonal).getByText('At Christmas and Halloween.')).toBeInTheDocument();
  await user.click(within(seasonal).getByRole('radio', { name: 'Off' }));
  await waitFor(() => expect(sent(calls, 'settings_set').at(-1)).toMatchObject({ settings: { seasonal: false } }));
});
