import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Instance } from '../../ipc/schema';
import { routeSnapshot } from '../../state/route';
import { runStore } from '../../state/runStore';
import { renderApp, sent } from '../../test/backend';
import { openTab } from '../../test/tabs';
import { InstanceSettings } from './InstanceSettings';

it('keeps the current loader and its version, even when the list no longer offers it', async () => {
  renderApp(<InstanceSettings id="asalith-fields" />);
  expect(await screen.findByRole('radio', { name: 'Fabric' })).toBeChecked();
  // The fixture list offers 0.19.x; the instance uses 0.16.14 and must keep it.
  expect(await screen.findByRole('combobox', { name: 'Loader version' })).toHaveValue('0.16.14');
});

it('shows a Forge instance on Forge and saves its game unchanged', async () => {
  const forge = { minecraft: '1.20.1', loader: { kind: 'forge', version: '47.2.0' } } as const;
  const { user, calls, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  backend.state.listing.instances[0]!.game = structuredClone(forge);
  expect(await screen.findByRole('radio', { name: 'Forge' })).toBeChecked();
  expect(await screen.findByRole('combobox', { name: 'Loader version' })).toHaveValue('47.2.0');
  await touchName(user);
  await user.click(await screen.findByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: { game: unknown } };
  expect(saved.instance.game).toEqual(forge);
});

/** Change the name, so Save turns on and the rest of the form goes out as it was. */
async function touchName(user: ReturnType<typeof renderApp>['user']) {
  await openTab('Game');
  await user.type(await screen.findByRole('textbox', { name: 'Name' }), '!');
}

it('keeps Save off until something changes, and off again once it is undone or saved', async () => {
  const { user, calls } = renderApp(<InstanceSettings id="asalith-fields" />);
  const name = await screen.findByRole('textbox', { name: 'Name' });
  await screen.findByRole('option', { name: /0\.19\.5/ });
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();
  await user.type(name, '!');
  expect(save).toBeEnabled();
  // Back to what is saved: nothing to save.
  await user.type(name, '{Backspace}');
  expect(save).toBeDisabled();
  await openTab('Memory');
  fireEvent.change(screen.getByRole('slider', { name: 'Memory' }), { target: { value: '2048' } });
  expect(save).toBeEnabled();
  await user.click(save);
  expect(await screen.findByText('Saved')).toBeInTheDocument();
  expect(save).toBeDisabled();
  expect(sent(calls, 'instance_update')).toHaveLength(1);
});

const failure = { category: 'game', code: 'java_test_failed', message: 'nope', fix: null, detail: null, params: {} };

async function chooseCustomJava(user: ReturnType<typeof renderApp>['user']) {
  await openTab('Java');
  await user.click(screen.getByRole('radio', { name: 'A Java installation I choose' }));
}

const TEMURIN_17 = 'C:/Program Files/Eclipse Adoptium/jdk-17.0.12.7-hotspot/bin/javaw.exe';
const TEMURIN_21 = 'C:/Program Files/Eclipse Adoptium/jdk-21.0.4.7-hotspot/bin/javaw.exe';

it('says which Java Automatic uses for this Minecraft version', async () => {
  renderApp(<InstanceSettings id="asalith-fields" />);
  await openTab('Java');
  expect(await screen.findByRole('radio', { name: 'Automatic (recommended)' })).toBeChecked();
  expect(await screen.findByText("Java 17 · Automatic (Mojang's official Java, managed by Perland)")).toBeInTheDocument();
});

it('saves memory and a Java found on this computer', async () => {
  const { user, calls } = renderApp(<InstanceSettings id="asalith-fields" />);
  await openTab('Memory');
  const slider = await screen.findByRole('slider', { name: 'Memory' });
  fireEvent.change(slider, { target: { value: '10240' } });
  expect(screen.getByText('10 GB')).toBeInTheDocument();
  expect(screen.getByText(/more than half of this computer's memory/)).toBeInTheDocument();
  await chooseCustomJava(user);
  const found = await screen.findByRole('radiogroup', { name: 'Java on this computer' });
  // The one that fits the instance's Minecraft (1.20.1 → Java 17) comes first.
  const options = within(found).getAllByRole('radio');
  expect(options[0]).toHaveAccessibleName(/Eclipse Temurin 17\.0\.12/);
  // Adoptium's Temurin is the suggested alternative; Automatic stays the recommended default.
  expect(within(options[0]!.closest('label')!).getByText(/Recommended alternative/)).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Automatic (recommended)' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Get Temurin/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await user.click(options[0]!);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: { java: unknown } };
  expect(saved.instance.java).toEqual({ memoryMb: 10240, path: TEMURIN_17, args: '' });
  expect(await screen.findByText('Saved')).toHaveAttribute('role', 'status');
});

it('warns when the chosen Java does not match, and saves only after "use it anyway"', async () => {
  const { user, calls } = renderApp(<InstanceSettings id="asalith-fields" />);
  await chooseCustomJava(user);
  await user.click(await screen.findByRole('radio', { name: /Oracle 1\.8\.0_421/ }));
  expect(screen.getByRole('alert')).toHaveTextContent("Minecraft 1.20.1 needs Java 17. Java 8 is too old, so the game won't start.");
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();
  await user.click(screen.getByRole('radio', { name: /Eclipse Temurin 21\.0\.4/ }));
  expect(screen.getByRole('alert')).toHaveTextContent('Minecraft 1.20.1 is made for Java 17. Java 21 is newer and may not work, especially with mods.');
  await user.click(screen.getByRole('switch', { name: 'Use this Java anyway' }));
  expect(save).toBeEnabled();
  await user.click(save);
  const saved = sent(calls, 'instance_update')[0] as { instance: { java: { path: string } } };
  expect(saved.instance.java.path).toBe(TEMURIN_21);
});

it('checks a Java the player browses to and judges it against the version', async () => {
  const { user, calls, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  const handle = backend.handle;
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => (cmd === 'plugin:dialog|open' ? Promise.resolve('D:/jdks/jdk-21/bin/javaw.exe') : handle(cmd, args)));
  await chooseCustomJava(user);
  await user.click(screen.getByRole('button', { name: 'Browse…' }));
  expect(await screen.findByRole('radio', { name: /Java 21\.0\.4.*D:\/jdks/ })).toBeChecked();
  expect(sent(calls, 'java_test')[0]).toEqual({ path: 'D:/jdks/jdk-21/bin/javaw.exe', minecraft: '1.20.1' });
  expect(await screen.findByRole('alert')).toHaveTextContent('Java 21 is newer');
});

describe('Javas on this computer, three to a page', () => {
  const javas = () => within(screen.getByRole('radiogroup', { name: 'Java on this computer' })).getAllByRole('radio');

  it('shows no pages for three Javas', async () => {
    const { user } = renderApp(<InstanceSettings id="asalith-fields" />);
    await chooseCustomJava(user);
    expect(await screen.findByRole('radio', { name: /Oracle 1\.8\.0_421/ })).toBeInTheDocument();
    expect(javas()).toHaveLength(3);
    expect(screen.queryByRole('navigation', { name: 'Java pages' })).not.toBeInTheDocument();
  });

  it('moves the fourth to the next page, and back', async () => {
    const { user, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
    const handle = backend.handle;
    vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => (cmd === 'plugin:dialog|open' ? Promise.resolve('D:/jdks/jdk-21/bin/javaw.exe') : handle(cmd, args)));
    await chooseCustomJava(user);
    await user.click(screen.getByRole('button', { name: 'Browse…' }));
    expect(await screen.findByRole('radio', { name: /D:\/jdks/ })).toBeChecked();
    const pages = within(screen.getByRole('navigation', { name: 'Java pages' }));
    expect(pages.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(javas()).toHaveLength(3);
    expect(pages.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await user.click(pages.getByRole('button', { name: 'Next page' }));
    expect(pages.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(javas()).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Oracle 1\.8\.0_421/ })).toBeInTheDocument();
    expect(pages.getByRole('button', { name: 'Next page' })).toBeDisabled();
    await user.click(pages.getByRole('button', { name: 'Previous page' }));
    expect(pages.getByText('Page 1 of 2')).toBeInTheDocument();
    // The chosen Java stays chosen whatever page is on view.
    expect(screen.getByRole('radio', { name: /D:\/jdks/ })).toBeChecked();
  });

  it('opens on the page of the Java the instance uses', async () => {
    const { backend } = renderApp(<InstanceSettings id="asalith-fields" />);
    backend.state.listing.instances[0]!.java.path = 'D:/jdks/jdk-21/bin/javaw.exe';
    const handle = backend.handle;
    const more = (n: number) => ({ path: `E:/java${n}/bin/javaw.exe`, major: 11, version: `11.0.${n}`, vendor: 'Zulu', fit: 'too_old', recommended: false });
    vi.spyOn(backend, 'handle').mockImplementation(async (cmd, args) => {
      const answer = await handle(cmd, args);
      if (cmd !== 'java_overview') return answer;
      const overview = answer as { installs: unknown[] };
      // Six found here, the chosen one last: the second page.
      return { ...overview, installs: [...overview.installs, more(1), more(2), { ...more(3), path: 'D:/jdks/jdk-21/bin/javaw.exe', major: 21, version: '21.0.4', vendor: 'Mine' }] };
    });
    await openTab('Java');
    expect(await screen.findByRole('radio', { name: /Mine 21\.0\.4/ })).toBeChecked();
    expect(within(screen.getByRole('navigation', { name: 'Java pages' })).getByText('Page 2 of 2')).toBeInTheDocument();
  });
});

it('shows why a browsed Java failed its check and will not save it', async () => {
  const { user, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  const handle = backend.handle;
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => (cmd === 'java_test' ? Promise.reject(failure) : handle(cmd, args)));
  await chooseCustomJava(user);
  await user.click(screen.getByRole('button', { name: 'Browse…' }));
  expect(await screen.findByRole('alert')).toHaveTextContent("That doesn't look like a working Java.");
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
});

it('keeps a stored Java chosen and saves it unchanged without asking again', async () => {
  const { user, calls, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  backend.state.listing.instances[0]!.java.path = TEMURIN_21;
  await openTab('Java');
  expect(await screen.findByRole('radio', { name: /Eclipse Temurin 21\.0\.4/ })).toBeChecked();
  expect(screen.getByRole('switch', { name: 'Use this Java anyway' })).toBeChecked();
  await touchName(user);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: { java: { path: string } } };
  expect(saved.instance.java.path).toBe(TEMURIN_21);
});

it('suggests Temurin from Adoptium when no Temurin fits the version', async () => {
  const { user, calls, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  const handle = backend.handle;
  const zulu = { path: 'C:/Program Files/Zulu/zulu-17/bin/javaw.exe', major: 17, version: '17.0.11', vendor: 'Azul Zulu', fit: 'matches', recommended: false };
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) =>
    cmd === 'java_overview' ? Promise.resolve({ required: 17, installs: [zulu] }) : handle(cmd, args),
  );
  await chooseCustomJava(user);
  expect(await screen.findByText('Want your own Java? We suggest Eclipse Temurin 17 from Adoptium.')).toBeInTheDocument();
  expect(screen.getByText(/Right for this version/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Get Temurin 17' }));
  await waitFor(() => expect(sent(calls, 'plugin:opener|open_url')[0]).toMatchObject({ url: 'https://adoptium.net/temurin/releases/?version=17' }));
});

it('says so when no Java is found on this computer', async () => {
  const { user, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  const handle = backend.handle;
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) =>
    cmd === 'java_overview' ? Promise.resolve({ required: 17, installs: [] }) : handle(cmd, args),
  );
  await chooseCustomJava(user);
  expect(await screen.findByText("We didn't find Java on this computer. Use Browse… to pick one.")).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
});

it('shows a failure to open the file dialog instead of leaving it unhandled', async () => {
  const { user, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  const handle = backend.handle;
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => (cmd === 'plugin:dialog|open' ? Promise.reject(new Error('no dialog')) : handle(cmd, args)));
  await chooseCustomJava(user);
  await user.click(screen.getByRole('button', { name: 'Browse…' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
});

it('clears "Saved" and a failed save as soon as the form changes again', async () => {
  const { user, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  await touchName(user);
  await user.click(await screen.findByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Saved')).toBeInTheDocument();
  await user.type(screen.getByRole('textbox', { name: 'Name' }), '!');
  expect(screen.queryByText('Saved')).not.toBeInTheDocument();

  const handle = backend.handle;
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => (cmd === 'instance_update' ? Promise.reject(failure) : handle(cmd, args)));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  await openTab('Memory');
  fireEvent.change(screen.getByRole('slider', { name: 'Memory' }), { target: { value: '2048' } });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('saves an untouched instance with its game exactly as it was, loader version included', async () => {
  const { user, calls } = renderApp(<InstanceSettings id="asalith-fields" />);
  await screen.findByRole('option', { name: /0\.19\.5/ });
  await touchName(user);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: { game: unknown } };
  expect(saved.instance.game).toEqual({ minecraft: '1.20.1', loader: { kind: 'fabric', version: '0.16.14' } });
});

it('saves an instance whose Minecraft version the catalog does not list unchanged', async () => {
  const { user, calls, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  backend.state.listing.instances[0]!.game = { minecraft: '1.2.5', loader: null };
  const select = await screen.findByRole('combobox', { name: 'Minecraft version' });
  await screen.findByRole('option', { name: '26.3' });
  expect(select).toHaveValue('1.2.5');
  await touchName(user);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: { game: unknown } };
  expect(saved.instance.game).toEqual({ minecraft: '1.2.5', loader: null });
});

it("sets a pack's update policy and leaves its game to the pack", async () => {
  const { user, calls } = renderApp(<InstanceSettings id="sky-islands" />);
  expect(await screen.findByText('The pack picks the Minecraft version and loader.')).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Minecraft version' })).not.toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Ask me' })).toBeChecked();
  await user.click(screen.getByRole('radio', { name: 'Automatic' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const [sentArgs] = sent(calls, 'instance_update') as { instance: Instance }[];
  expect(sentArgs!.instance.updatePolicy).toBe('auto');
  expect(sentArgs!.instance.game).toEqual({ minecraft: '1.20.1', loader: { kind: 'forge', version: '47.4.22' } });
});

it('shows a server section and no Updates control for a server instance', async () => {
  const { user } = renderApp(<InstanceSettings id="survival" />, { server: 'online' });
  expect(await screen.findByText('Invite from play.example.com')).toBeInTheDocument();
  expect(screen.queryByRole('radio', { name: 'Automatic' })).not.toBeInTheDocument();
  await openTab('Server');
  await user.click(screen.getByRole('button', { name: 'Copy link' }));
  expect(await navigator.clipboard.readText()).toBe(`https://play.example.com/${'A'.repeat(43)}`);
  await user.click(screen.getByRole('button', { name: 'Use a new link' }));
  expect(routeSnapshot()).toEqual({ name: 'joinServer', invite: '', relinkFor: 'survival' });
});

it('keeps a running server on its link, and says why', async () => {
  renderApp(<InstanceSettings id="survival" />, { server: 'online' });
  await screen.findByText('Invite from play.example.com');
  await openTab('Server');
  act(() => runStore.apply({ type: 'run_state', instance: 'survival', state: 'syncing', exit: null, update: null }));
  const button = screen.getByRole('button', { name: 'Use a new link' });
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription('Stop the game to use a new link.');
  act(() => runStore.apply({ type: 'run_state', instance: 'survival', state: 'idle', exit: null, update: null }));
  expect(screen.getByRole('button', { name: 'Use a new link' })).toBeEnabled();
  expect(screen.queryByText('Stop the game to use a new link.')).not.toBeInTheDocument();
});

it('keeps the Server section off pack instances', async () => {
  renderApp(<InstanceSettings id="sky-islands" />);
  await screen.findByRole('radio', { name: 'Automatic' });
  expect(screen.queryByRole('tab', { name: 'Server' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Server', hidden: true })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Link to a server' })).not.toBeInTheDocument();
});

it('offers a plain instance a link to a server, except while it runs', async () => {
  const { user } = renderApp(<InstanceSettings id="asalith-fields" />);
  await openTab('Server');
  expect(screen.getByRole('heading', { name: 'Server' })).toBeVisible();
  expect(screen.getByText('Link this instance to a Perland server and it updates with the server.')).toBeInTheDocument();
  act(() => runStore.apply({ type: 'run_state', instance: 'asalith-fields', state: 'running', exit: null, update: null }));
  const button = screen.getByRole('button', { name: 'Link to a server' });
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription('Stop the game to link this instance.');
  act(() => runStore.apply({ type: 'run_state', instance: 'asalith-fields', state: 'idle', exit: null, update: null }));
  await user.click(screen.getByRole('button', { name: 'Link to a server' }));
  expect(routeSnapshot()).toEqual({ name: 'joinServer', invite: '', linkFor: 'asalith-fields' });
});

it('saves the Java arguments as typed', async () => {
  const { user, calls } = renderApp(<InstanceSettings id="asalith-fields" />);
  await openTab('Java');
  const field = await screen.findByRole('textbox', { name: 'Java arguments' });
  expect(field).toHaveValue('');
  await user.click(field);
  await user.paste('-XX:+UseG1GC -Dx="a b"');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: { java: unknown } };
  expect(saved.instance.java).toEqual({ memoryMb: 4096, path: null, args: '-XX:+UseG1GC -Dx="a b"' });
  expect(await screen.findByText('Saved')).toBeInTheDocument();
});

it('shows a stored Java arguments value and saves it unchanged', async () => {
  const { user, calls, backend } = renderApp(<InstanceSettings id="asalith-fields" />);
  backend.state.listing.instances[0]!.java.args = '-XX:+UseZGC -Dname="two words"';
  await openTab('Java');
  const field = await screen.findByRole('textbox', { name: 'Java arguments' });
  expect(field).toHaveValue('-XX:+UseZGC -Dname="two words"');
  await touchName(user);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: { java: { args: string } } };
  expect(saved.instance.java.args).toBe('-XX:+UseZGC -Dname="two words"');
});

it('shows a refused argument under the field, opening Java to show it', async () => {
  const { user } = renderApp(<InstanceSettings id="asalith-fields" />);
  await openTab('Java');
  const field = await screen.findByRole('textbox', { name: 'Java arguments' });
  await user.click(field);
  await user.paste('-Xmx4G');
  // Saved from another part: the refusal brings the player back to the field.
  await openTab('Game');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const message = 'Memory is set with the slider, not in the Java arguments.';
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(field).toHaveAccessibleDescription(message);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  // Java opens and the field takes the focus, so the message is never left out of sight.
  expect(screen.getByRole('tab', { name: 'Java' })).toHaveAttribute('aria-selected', 'true');
  expect(field).toBeVisible();
  expect(field).toHaveFocus();
  await user.clear(field);
  expect(screen.queryByText(message)).not.toBeInTheDocument();
  expect(field).not.toHaveAttribute('aria-invalid');
});

it('gives the game window a part of its own, and holds the instance and Save in the side plate', async () => {
  renderApp(<InstanceSettings id="asalith-fields" />);
  await openTab('Game window');
  expect(within(screen.getByRole('tabpanel', { name: 'Game window' })).getByRole('group', { name: 'Game window' })).toBeVisible();
  const plate = within(screen.getByRole('complementary'));
  expect(plate.getByText('Asalith Fields')).toBeInTheDocument();
  expect(plate.getByText('Minecraft 1.20.1 · Fabric 0.16.14')).toBeInTheDocument();
  expect(plate.getByRole('button', { name: 'Save' })).toBeDisabled();
});

it('opens the game window as before until the player picks a size', async () => {
  const { user, calls } = renderApp(<InstanceSettings id="asalith-fields" />);
  await openTab('Game window');
  expect(await screen.findByRole('radio', { name: "Game's default" })).toBeChecked();
  expect(screen.queryByRole('spinbutton', { name: 'Width' })).not.toBeInTheDocument();
  await touchName(user);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: Instance };
  expect(saved.instance.window).toEqual({ mode: 'default' });
});

it('saves a window size, starting from 1280 × 720', async () => {
  const { user, calls } = renderApp(<InstanceSettings id="asalith-fields" />);
  await openTab('Game window');
  await user.click(await screen.findByRole('radio', { name: 'Custom size' }));
  const width = screen.getByRole('spinbutton', { name: 'Width' });
  const height = screen.getByRole('spinbutton', { name: 'Height' });
  expect(width).toHaveValue(1280);
  expect(height).toHaveValue(720);
  await user.clear(width);
  await user.type(width, '1920');
  await user.clear(height);
  await user.type(height, '1080');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: Instance };
  expect(saved.instance.window).toEqual({ mode: 'size', width: 1920, height: 1080 });
});

it('shows a saved size and saves full screen', async () => {
  const { user, calls } = renderApp(<InstanceSettings id="creative-flat" />);
  await openTab('Game window');
  expect(await screen.findByRole('radio', { name: 'Custom size' })).toBeChecked();
  expect(screen.getByRole('spinbutton', { name: 'Width' })).toHaveValue(1920);
  await user.click(screen.getByRole('radio', { name: 'Full screen' }));
  expect(screen.queryByRole('spinbutton', { name: 'Width' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const saved = sent(calls, 'instance_update')[0] as { instance: Instance };
  expect(saved.instance.window).toEqual({ mode: 'fullscreen' });
});

it('holds Save while the size is out of range, and says the limits', async () => {
  const { user } = renderApp(<InstanceSettings id="asalith-fields" />);
  await openTab('Game window');
  await user.click(await screen.findByRole('radio', { name: 'Custom size' }));
  const width = screen.getByRole('spinbutton', { name: 'Width' });
  await user.clear(width);
  await user.type(width, '100');
  expect(width).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByText('Use at least 320 × 240 and at most 16384 on each side.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await user.clear(width);
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await user.type(width, '800');
  expect(width).not.toHaveAttribute('aria-invalid');
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
});

describe('arriving with a focus', () => {
  it('lands on the chosen loader', async () => {
    renderApp(<InstanceSettings id="creative-flat" focus="loader" />);
    const none = await screen.findByRole('radio', { name: 'None' });
    await waitFor(() => expect(none).toHaveFocus());
  });

  it('lands on the memory slider', async () => {
    renderApp(<InstanceSettings id="asalith-fields" focus="memory" />);
    const slider = await screen.findByRole('slider', { name: 'Memory' });
    await waitFor(() => expect(slider).toHaveFocus());
  });

  it('lands on Mods & packs', async () => {
    renderApp(<InstanceSettings id="asalith-fields" focus="content" />);
    const heading = await screen.findByRole('heading', { name: 'Mods & packs' });
    expect(screen.getByRole('tab', { name: 'Mods & packs' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('lands on the Game heading for a pack, which picks its own loader', async () => {
    renderApp(<InstanceSettings id="sky-islands" focus="loader" />);
    const heading = await screen.findByRole('heading', { name: 'Game' });
    await waitFor(() => expect(heading).toHaveFocus());
  });
});

describe('Mods & packs section', () => {
  it('counts what the instance has and opens each tab', async () => {
    const { user } = renderApp(<InstanceSettings id="asalith-fields" />);
    await openTab('Mods & packs');
    const section = (await screen.findByRole('heading', { name: 'Mods & packs' })).closest('section')!;
    expect(await within(section).findByRole('button', { name: 'Mods 3' })).toBeInTheDocument();
    expect(await within(section).findByRole('button', { name: 'Resource packs 2' })).toBeInTheDocument();
    expect(await within(section).findByRole('button', { name: 'Shaders 1' })).toBeInTheDocument();
    expect(within(section).getByText('Open a tab to find more, or look around in Mods & more.')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Mods 3' }));
    // No tab means Mods, as the tabs themselves route.
    expect(routeSnapshot()).toEqual({ name: 'mods', id: 'asalith-fields' });
  });

  it("leads each key with its tab's own glyph", async () => {
    renderApp(<InstanceSettings id="asalith-fields" />);
    await openTab('Mods & packs');
    const section = (await screen.findByRole('heading', { name: 'Mods & packs' })).closest('section')!;
    for (const name of ['Mods 3', 'Resource packs 2', 'Shaders 1']) {
      const key = await within(section).findByRole('button', { name });
      expect(key.querySelector('svg')).not.toBeNull();
    }
    // Three different glyphs: the box, the picture and the sun.
    const glyphs = within(section)
      .getAllByRole('button')
      .map((key) => key.querySelector('svg')?.innerHTML);
    expect(new Set(glyphs).size).toBe(3);
  });

  it('opens the Shaders tab', async () => {
    const { user } = renderApp(<InstanceSettings id="asalith-fields" />);
    await openTab('Mods & packs');
    await user.click(await screen.findByRole('button', { name: 'Shaders 1' }));
    expect(routeSnapshot()).toEqual({ name: 'mods', id: 'asalith-fields', tab: 'shader' });
  });

  it("counts a pack's own mods with the player's", async () => {
    renderApp(<InstanceSettings id="sky-islands" />);
    await openTab('Mods & packs');
    expect(await screen.findByRole('button', { name: 'Mods 4' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Resource packs 1' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Shaders 0' })).toBeInTheDocument();
  });

  it('shows no count until it is known', async () => {
    const { backend } = renderApp(<InstanceSettings id="asalith-fields" />);
    const handle = backend.handle;
    vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => (cmd === 'mods_list' ? new Promise(() => {}) : handle(cmd, args)));
    await openTab('Mods & packs');
    expect(await screen.findByRole('button', { name: 'Resource packs 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mods' })).toBeInTheDocument();
  });

  it('says on vanilla what works without a loader', async () => {
    renderApp(<InstanceSettings id="creative-flat" />);
    await openTab('Mods & packs');
    expect(await screen.findByText('Resource packs work on any instance. Mods and shaders need a loader.')).toBeInTheDocument();
  });
});

describe('loader hint', () => {
  const hint = 'Mods and shaders need a loader. Fabric works with most of them.';

  it('shows under the loader choice while None is chosen', async () => {
    const { user } = renderApp(<InstanceSettings id="creative-flat" />);
    expect(await screen.findByText(hint)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Fabric' }));
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
  });

  it('stays off a modded instance', async () => {
    renderApp(<InstanceSettings id="asalith-fields" />);
    await screen.findByRole('radio', { name: 'Fabric' });
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
  });
});

describe('tabs', () => {
  const tabs = () => within(screen.getByRole('tablist', { name: 'Instance settings' }));

  it('names the parts this instance has and opens each', async () => {
    const { user } = renderApp(<InstanceSettings id="asalith-fields" />);
    await screen.findByRole('textbox', { name: 'Name' });
    expect(tabs().getAllByRole('tab').map((b) => b.textContent)).toEqual(['Game', 'Game window', 'Mods & packs', 'Memory', 'Java', 'Server']);
    await user.click(tabs().getByRole('tab', { name: 'Java' }));
    expect(screen.getByRole('group', { name: 'Java' })).toBeVisible();
    await user.click(tabs().getByRole('tab', { name: 'Memory' }));
    expect(screen.getByRole('slider', { name: 'Memory' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
  });

  it('leaves out Server on a pack that is not a server', async () => {
    renderApp(<InstanceSettings id="sky-islands" />);
    await screen.findByRole('radio', { name: 'Automatic' });
    expect(tabs().queryByRole('tab', { name: 'Server' })).not.toBeInTheDocument();
    expect(tabs().getByRole('tab', { name: 'Game' })).toBeInTheDocument();
  });
});
