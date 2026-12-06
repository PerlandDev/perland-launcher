import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MOCK_INVITE } from '../../ipc/mockServers';
import { renderApp, sent } from '../../test/backend';
import { useBellFeed } from './useBellFeed';

function Probe() {
  const items = useBellFeed();
  return <p data-testid="kinds">{items.map((i) => (i.kind === 'news' ? `news:${i.name}` : i.kind)).join(',')}</p>;
}

it("reads each server's news and lists it under the instance's name", async () => {
  const { calls } = renderApp(<Probe />, { server: 'online' });
  expect(await screen.findByText(/news:/)).toBeInTheDocument();
  expect(sent(calls, 'server_news').some((args) => (args as { invite: string }).invite === MOCK_INVITE)).toBe(true);
});

it('puts a ready update first', async () => {
  renderApp(<Probe />, { server: 'online', update: { state: 'ready', version: '0.2.0-beta.2' } });
  expect(await screen.findByText(/^update,news:/)).toBeInTheDocument();
});
