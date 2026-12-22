import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { stopMockRuns } from '../../ipc/mock';
import { MOCK_SERVER_ID } from '../../ipc/mockServers';
import { renderApp } from '../../test/backend';
import { Mods } from './Mods';

afterEach(() => stopMockRuns());

const long = { longLists: true };
const field = () => screen.getByRole('searchbox', { name: 'Filter this list' });

describe('the Mods & packs filter', () => {
  it('stays away while the whole list fits at a glance', async () => {
    renderApp(<Mods id="asalith-fields" />);
    expect(await screen.findByText('sodium-fabric-0.5.8+mc1.20.1')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox', { name: 'Filter this list' })).not.toBeInTheDocument();
    // The tabs sit in the same row either way, so their focus ring keeps its room above them.
    expect(screen.getByRole('tablist').parentElement).toHaveClass('content-tabs-row');
  });

  it("sits in the tabs' row on a long list and narrows every section as the player types", async () => {
    const { user } = renderApp(<Mods id="sky-islands" />, long);
    expect(await screen.findByText('Lithium')).toBeInTheDocument();
    expect(screen.getByRole('tablist').parentElement).toContainElement(field());
    expect(field()).toHaveAttribute('placeholder', 'Filter these 34 mods');

    await user.type(field(), 'lith');
    expect(screen.getByText('Lithium')).toBeInTheDocument();
    expect(screen.queryByText('Create')).not.toBeInTheDocument();
    expect(screen.getByText('Sky Islands · 1 of 34 mods')).toBeInTheDocument();
    // The player's own jars match nothing, so their section goes, heading and all.
    expect(screen.queryByRole('heading', { name: 'Your additions' })).not.toBeInTheDocument();
    // Iris, the optional mod, is filtered out, and so is the note about optional mods.
    expect(screen.queryByText(/Optional mods change/)).not.toBeInTheDocument();
  });

  it('finds a name typed without its accents', async () => {
    const { user } = renderApp(<Mods id="sky-islands" />, long);
    await user.type(await screen.findByRole('searchbox', { name: 'Filter this list' }), 'nandu');
    expect(screen.getByText('Ñandú Lib')).toBeInTheDocument();
  });

  it('says so when nothing matches', async () => {
    const { user } = renderApp(<Mods id="sky-islands" />, long);
    await user.type(await screen.findByRole('searchbox', { name: 'Filter this list' }), 'zzzz');
    expect(screen.getByText('Nothing here matches “zzzz”.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'From the pack' })).not.toBeInTheDocument();
  });

  it('empties on Escape, which then goes no further', async () => {
    const { user } = renderApp(<Mods id="sky-islands" />, long);
    await user.type(await screen.findByRole('searchbox', { name: 'Filter this list' }), 'lith');
    await user.keyboard('{Escape}');
    expect(field()).toHaveValue('');
    expect(field()).toHaveFocus();
    expect(screen.getByText('Create')).toBeInTheDocument();
  });

  it('takes focus on Ctrl+F and on /', async () => {
    const { user } = renderApp(<Mods id="sky-islands" />, long);
    await screen.findByRole('searchbox', { name: 'Filter this list' });
    await user.keyboard('{Control>}f{/Control}');
    expect(field()).toHaveFocus();
    field().blur();
    await user.keyboard('/');
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue('');
  });

  it("filters the player's own jars, which keep their switches", async () => {
    const { user } = renderApp(<Mods id="asalith-fields" />, long);
    await user.type(await screen.findByRole('searchbox', { name: 'Filter this list' }), 'cloth');
    expect(screen.getByRole('switch', { name: 'Use cloth-config-1.6.0' })).toBeInTheDocument();
    expect(screen.queryByText('sodium-fabric-0.5.8+mc1.20.1')).not.toBeInTheDocument();
    expect(screen.getByText('Asalith Fields · 1 of 15 mods')).toBeInTheDocument();
  });

  it('filters resource packs too', async () => {
    const { user } = renderApp(<Mods id="asalith-fields" tab="resource_pack" />, long);
    const input = await screen.findByRole('searchbox', { name: 'Filter this list' });
    expect(input).toHaveAttribute('placeholder', 'Filter these 16 resource packs');
    await user.type(input, 'fresh');
    expect(screen.getByText('Fresh Animations')).toBeInTheDocument();
    expect(screen.queryByText('Faithful 32x')).not.toBeInTheDocument();
    expect(screen.getByText('Asalith Fields · 1 of 16 resource packs')).toBeInTheDocument();
  });

  it("filters the player's server's modpack, waiting changes included", async () => {
    const { user } = renderApp(<Mods id={MOCK_SERVER_ID} />, { perland: 'signedIn', server: 'online', serverPack: 'owned', longLists: true });
    const input = await screen.findByRole('searchbox', { name: 'Filter this list' });
    await waitFor(() => expect(screen.getByRole('region', { name: 'On the server' })).toBeInTheDocument());
    await user.type(input, 'farmer');
    expect(within(screen.getByRole('region', { name: 'On the server' })).getByText("Farmer's Delight")).toBeInTheDocument();
    expect(screen.queryByText('Lithium')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Waiting to apply' })).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'create');
    expect(within(screen.getByRole('region', { name: 'Waiting to apply' })).getByText('Create')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'On the server' })).not.toBeInTheDocument();
  });
});
