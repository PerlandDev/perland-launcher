import { emit } from '@tauri-apps/api/event';
import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CLOSE_REQUESTED } from './ipc/events';
import { createMockBackend } from './ipc/mock';
import { qk } from './state/queries';
import { renderApp, sent } from './test/backend';
import { renderWithProviders } from './test/render';
import App from './App';

describe('App', () => {
  it('starts with the first-run flow on a fresh install', async () => {
    renderApp(<App />, { firstRun: true });
    expect(await screen.findByRole('heading', { name: 'Welcome to Perland' })).toBeInTheDocument();
  });

  it('shows the rail and the selected instance otherwise', async () => {
    renderApp(<App />);
    expect(await screen.findByRole('navigation', { name: 'Instances' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Asalith Fields' })).toBeInTheDocument();
  });

  it('never lets a screen widen the window past its edge, with either rail', async () => {
    // A bare `1fr` column grows to its content's narrowest width, which pushed the title bar's close key out of a small
    // window (Mods & more with the wide rail). The screen's column may only ever take the room that is left.
    renderApp(<App />, { railExpanded: true });
    const rail = await screen.findByRole('navigation', { name: 'Instances' });
    const shell = rail.parentElement!;
    expect(shell.className).toContain('grid-cols-[15rem_minmax(0,1fr)]');
    expect(shell.className).not.toMatch(/_1fr\]/);
  });

  it('with glass on, shows the instance art blurred behind the chrome on every screen, Home included', async () => {
    const { user } = renderApp(<App />, { glass: true });
    await screen.findByRole('heading', { name: 'Asalith Fields' });
    // Home: the title bar and the rail are glass over the art; the middle is Home's own art, so it is left alone.
    const atHome = document.querySelector('.glass-backdrop');
    expect(atHome).toHaveAttribute('aria-hidden', 'true');
    expect(atHome?.querySelector('svg')).not.toBeNull();
    expect(document.querySelector('[data-backdrop]')).toHaveAttribute('data-backdrop', 'home');
    await user.click(screen.getByRole('button', { name: 'Servers' }));
    await screen.findByRole('heading', { name: 'Servers', level: 1 });
    // Any other screen: the middle is glass too.
    expect(document.querySelector('.glass-backdrop')).not.toBeNull();
    expect(document.querySelector('[data-backdrop]')).toHaveAttribute('data-backdrop', 'screen');
  });

  it('frames every screen with the molding Home has where it meets the title bar and the rail', async () => {
    const { user } = renderApp(<App />);
    await screen.findByRole('heading', { name: 'Asalith Fields' });
    // Home's marquee draws its own molding, so the screen's frame stays off there.
    expect(screen.getByRole('main')).not.toHaveClass('screen-molding');
    await user.click(screen.getByRole('button', { name: 'Servers' }));
    await screen.findByRole('heading', { name: 'Servers', level: 1 });
    expect(screen.getByRole('main')).toHaveClass('screen-molding');
  });

  it('draws nothing behind the screens while glass is off', async () => {
    const { user } = renderApp(<App />);
    await screen.findByRole('heading', { name: 'Asalith Fields' });
    await user.click(screen.getByRole('button', { name: 'Servers' }));
    await screen.findByRole('heading', { name: 'Servers', level: 1 });
    expect(document.querySelector('.glass-backdrop')).toBeNull();
    expect(document.querySelector('[data-backdrop]')).toBeNull();
  });

  it('lets each place arrive in its own way, again at every move, without starting anything over', async () => {
    const { user } = renderApp(<App />);
    const name = await screen.findByRole('heading', { name: 'Asalith Fields' });
    const frame = name.closest('.arrive')!;
    // An instance powers on; any other screen drops in. The beat flips at each move, which is what replays the entrance.
    expect(frame).toHaveAttribute('data-arrive', 'home');
    const first = frame.getAttribute('data-beat');
    await user.click(screen.getByRole('button', { name: 'Creative Flat' }));
    await screen.findByRole('heading', { name: 'Creative Flat' });
    expect(frame).toHaveAttribute('data-arrive', 'home');
    expect(frame.getAttribute('data-beat')).not.toBe(first);
    // The same frame and the same Home, moved on: nothing was thrown away and built again.
    expect(screen.getByRole('heading', { name: 'Creative Flat' }).closest('.arrive')).toBe(frame);
    const second = frame.getAttribute('data-beat');
    await user.click(screen.getByRole('button', { name: 'Servers' }));
    await screen.findByRole('heading', { name: 'Servers', level: 1 });
    expect(frame).toHaveAttribute('data-arrive', 'screen');
    expect(frame.getAttribute('data-beat')).not.toBe(second);
  });

  it('arrives smoothly unless Settings say otherwise', async () => {
    renderApp(<App />);
    const name = await screen.findByRole('heading', { name: 'Asalith Fields' });
    expect(name.closest('.arrive')).toHaveAttribute('data-style', 'smooth');
  });

  it.each(['stepped', 'smooth', 'off'] as const)('arrives the way Settings say: %s', async (transitions) => {
    renderApp(<App />, { transitions });
    const name = await screen.findByRole('heading', { name: 'Asalith Fields' });
    expect(name.closest('.arrive')).toHaveAttribute('data-style', transitions);
  });

  it('never lets the frame around a screen scroll, so the screen and the activity drawer stay put (#121)', async () => {
    renderApp(<App />);
    await screen.findByRole('heading', { name: 'Asalith Fields' });
    // `overflow: hidden` still scrolls when something inside takes focus; `clip` makes `main` no scroller at all.
    const main = screen.getByRole('main');
    expect(main).toHaveClass('overflow-clip');
    expect(main).not.toHaveClass('overflow-hidden');
  });

  it('asks before quitting while a game runs', async () => {
    const { user, calls } = renderApp(<App />);
    await screen.findByRole('heading', { name: 'Asalith Fields' });
    await act(() => emit(CLOSE_REQUESTED));
    const dialog = await screen.findByRole('dialog', { name: 'A game is still running' });
    expect(dialog).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quit and stop games' }));
    expect(sent(calls, 'quit')).toEqual([{ stopGames: true }]);
  });

  it('does not fall through to the shell when the settings cannot be loaded, and can try again', async () => {
    const backend = createMockBackend();
    let failing = true;
    const { user } = renderWithProviders(<App />, {
      ipc: (cmd, args) => {
        if (cmd === 'settings_get' && failing) {
          return Promise.reject({ category: 'game', code: 'internal', message: 'x', fix: null, detail: null, params: {} });
        }
        return backend.handle(cmd, args);
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Something unexpected went wrong.');
    expect(screen.queryByRole('navigation', { name: 'Instances' })).not.toBeInTheDocument();
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('navigation', { name: 'Instances' })).toBeInTheDocument();
  });

  it('keeps the error screen up, busy, while a retry of the settings is in flight', async () => {
    const backend = createMockBackend();
    let attempts = 0;
    let release: () => void = () => {};
    const { user } = renderWithProviders(<App />, {
      ipc: (cmd, args) => {
        if (cmd !== 'settings_get') return backend.handle(cmd, args);
        attempts += 1;
        if (attempts === 1) {
          return Promise.reject({ category: 'game', code: 'internal', message: 'x', fix: null, detail: null, params: {} });
        }
        return new Promise((resolve) => {
          release = () => resolve(backend.handle(cmd, args));
        });
      },
    });
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(attempts).toBe(2));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Loading…' })).toBeDisabled();
    expect(screen.getByRole('banner')).toBeInTheDocument(); // the title bar
    await act(async () => release());
    expect(await screen.findByRole('navigation', { name: 'Instances' })).toBeInTheDocument();
  });

  it('keeps the shell up when a background refetch of the settings fails', async () => {
    const backend = createMockBackend();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    let failing = false;
    const { qc } = renderWithProviders(<App />, {
      ipc: (cmd, args) =>
        cmd === 'settings_get' && failing
          ? Promise.reject({ category: 'game', code: 'internal', message: 'x', fix: null, detail: null, params: {} })
          : backend.handle(cmd, args),
    });
    expect(await screen.findByRole('navigation', { name: 'Instances' })).toBeInTheDocument();
    failing = true;
    await act(async () => {
      await qc.refetchQueries({ queryKey: qk.settings });
    });
    expect(qc.getQueryState(qk.settings)?.status).toBe('error');
    expect(screen.getByRole('navigation', { name: 'Instances' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(errors).not.toHaveBeenCalled();
  });

  it('applies the language stored in the settings on load', async () => {
    const backend = createMockBackend();
    renderWithProviders(<App />, {
      ipc: async (cmd, args) => {
        const result = await backend.handle(cmd, args);
        return cmd === 'settings_get' ? { ...(result as object), language: 'es' } : result;
      },
    });
    expect(await screen.findByRole('navigation', { name: 'Instancias' })).toBeInTheDocument();
  });
});
