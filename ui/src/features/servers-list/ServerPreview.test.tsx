import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockBackend } from '../../ipc/mock';
import { inviteOf, MOCK_PUBLIC_SERVERS } from '../../ipc/mockServers';
import { navigate, routeSnapshot } from '../../state/route';
import { renderWithProviders } from '../../test/render';
import { ServerPreview } from './ServerPreview';

const EMBER = inviteOf('M');
const GREEN = inviteOf('N');
const cardOf = (invite: string) => MOCK_PUBLIC_SERVERS.find((c) => c.invite === invite)!;

function renderPreview(invite: string, { onClose = vi.fn(), onExpand = vi.fn() } = {}) {
  const backend = createMockBackend();
  const result = renderWithProviders(<ServerPreview invite={invite} card={cardOf(invite)} onClose={onClose} onExpand={onExpand} />, {
    ipc: (cmd, args) => backend.handle(cmd, args),
  });
  return { ...result, onClose, onExpand };
}

describe('ServerPreview', () => {
  beforeEach(() => navigate({ name: 'servers', preview: EMBER }));
  afterEach(() => {
    // Restore jsdom's missing matchMedia.
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it('premium preview shows banner, next event, three packages, Open full site', async () => {
    const { container } = renderPreview(EMBER);
    const panel = await screen.findByRole('complementary', { name: 'Emberfall preview' });
    expect(await within(panel).findByRole('button', { name: 'Open full site' })).toBeInTheDocument();
    // The banner: the server's art behind its crest and name.
    expect(container.querySelector('.server-preview-banner .marquee')).not.toBeNull();
    expect(within(panel).getByRole('heading', { name: 'Emberfall' })).toBeInTheDocument();
    expect(within(panel).getByText('A volcanic survival server. Bring a fire resistance potion.')).toBeInTheDocument();
    // The next event, ringed in the server's colour.
    const event = await within(panel).findByText('Nether siege');
    expect(event.closest('.server-preview-event')).not.toBeNull();
    // Three packages, the featured one first.
    const store = within(panel).getByRole('list', { name: 'From the store' });
    expect(within(store).getAllByRole('listitem').map((li) => li.querySelector('.server-preview-package-name')?.textContent)).toEqual([
      'Ember VIP',
      'Blaze rank',
      'Lava boost',
    ]);
    // The latest news post.
    expect(await within(panel).findByText('Season 6 patch notes')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('plain preview has no Open full site and offers Open the store when the server sells', async () => {
    const backend = createMockBackend();
    const calls: [string, unknown][] = [];
    const { user } = renderWithProviders(<ServerPreview invite={GREEN} card={cardOf(GREEN)} onClose={vi.fn()} onExpand={vi.fn()} />, {
      ipc: (cmd, args) => {
        calls.push([cmd, args]);
        return backend.handle(cmd, args);
      },
    });
    const panel = await screen.findByRole('complementary', { name: 'Greenhollow preview' });
    const open = await within(panel).findByRole('button', { name: 'Open the store' });
    expect(within(panel).queryByRole('button', { name: 'Open full site' })).toBeNull();
    expect(within(panel).getByText('Support Greenhollow')).toBeInTheDocument();
    expect(within(panel).getByText('greenhollow.perland.world')).toBeInTheDocument();
    expect(panel.querySelector('.server-preview-banner')).toBeNull();
    await user.click(open);
    await waitFor(() => expect(calls.filter(([c]) => c === 'open_link').map(([, a]) => a)).toEqual([{ url: `${GREEN}/store` }]));
  });

  it('a plain preview of a server that sells nothing has no store box', async () => {
    const backend = createMockBackend();
    renderWithProviders(<ServerPreview invite={inviteOf('A')} card={cardOf(inviteOf('A'))} onClose={vi.fn()} onExpand={vi.fn()} />, {
      ipc: (cmd, args) => backend.handle(cmd, args),
    });
    const panel = await screen.findByRole('complementary', { name: 'Survival preview' });
    await waitFor(() => expect(within(panel).getByRole('button', { name: 'Play' })).toBeInTheDocument());
    expect(within(panel).queryByRole('button', { name: 'Open the store' })).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'Open full site' })).toBeNull();
  });

  it('the close key closes it', async () => {
    const { user, onClose } = renderPreview(EMBER);
    const panel = await screen.findByRole('complementary', { name: 'Emberfall preview' });
    await user.click(within(panel).getByRole('button', { name: 'Close preview' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Open full site grows the banner, then opens the Room', async () => {
    const { user, onExpand } = renderPreview(EMBER);
    const panel = await screen.findByRole('complementary', { name: 'Emberfall preview' });
    await user.click(await within(panel).findByRole('button', { name: 'Open full site' }));
    expect(panel).toHaveAttribute('data-grow');
    expect(onExpand).not.toHaveBeenCalled();
    await waitFor(() => expect(onExpand).toHaveBeenCalledTimes(1));
  });

  it('reduced motion: the grow is an instant cut', async () => {
    window.matchMedia = ((query: string) =>
      ({ matches: query.includes('prefers-reduced-motion'), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const { user, onExpand } = renderPreview(EMBER);
    const panel = await screen.findByRole('complementary', { name: 'Emberfall preview' });
    await user.click(await within(panel).findByRole('button', { name: 'Open full site' }));
    expect(onExpand).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-grow]')).toBeNull();
    expect(routeSnapshot()).toEqual({ name: 'servers', preview: EMBER });
  });

  it('owner text is drawn as text', async () => {
    const backend = createMockBackend();
    renderWithProviders(<ServerPreview invite={EMBER} card={cardOf(EMBER)} onClose={vi.fn()} onExpand={vi.fn()} />, {
      ipc: async (cmd, args) => {
        const reply = await backend.handle(cmd, args);
        return cmd === 'server_site' && reply ? { ...(reply as object), page: { ...(reply as { page: object }).page, tagline: '<b>x</b>' } } : reply;
      },
    });
    const tagline = await screen.findByText('<b>x</b>');
    expect(tagline.querySelector('b')).toBeNull();
  });

  it('without the list card, the key says Add server and opens the join', async () => {
    const backend = createMockBackend();
    const { user } = renderWithProviders(<ServerPreview invite={EMBER} card={null} onClose={vi.fn()} onExpand={vi.fn()} />, {
      ipc: (cmd, args) => backend.handle(cmd, args),
    });
    const panel = await screen.findByRole('complementary', { name: 'Emberfall preview' });
    expect(within(panel).queryByRole('button', { name: 'Play' })).toBeNull();
    await user.click(within(panel).getByRole('button', { name: 'Add server' }));
    expect(routeSnapshot()).toEqual({ name: 'joinServer', invite: EMBER });
  });

  it('a site that cannot be read gets the plain panel', async () => {
    const backend = createMockBackend();
    renderWithProviders(<ServerPreview invite={EMBER} card={cardOf(EMBER)} onClose={vi.fn()} onExpand={vi.fn()} />, {
      ipc: (cmd, args) =>
        cmd === 'server_site'
          ? Promise.reject({ category: 'network', code: 'host_unreachable', message: 'x', fix: null, detail: null, params: { host: 'play.example.com' } })
          : backend.handle(cmd, args),
    });
    const panel = await screen.findByRole('complementary', { name: 'Emberfall preview' });
    await waitFor(() => expect(panel.querySelector('.server-preview-banner')).toBeNull());
    expect(within(panel).queryByRole('button', { name: 'Open full site' })).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('shows the preview in Spanish', async () => {
    const { default: i18n } = await import('../../i18n');
    await i18n.changeLanguage('es');
    try {
      renderPreview(EMBER);
      const panel = await screen.findByRole('complementary', { name: 'Vista previa de Emberfall' });
      expect(await within(panel).findByRole('button', { name: 'Abrir el sitio completo' })).toBeInTheDocument();
      expect(within(panel).getByRole('list', { name: 'De la tienda' })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('en');
    }
  });
});
