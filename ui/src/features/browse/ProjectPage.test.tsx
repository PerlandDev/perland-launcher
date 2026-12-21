import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import projectFx from '../../ipc/contract/project_detail.json';
import type { ProjectDetail } from '../../ipc/schema';
import { routeSnapshot } from '../../state/route';
import { renderApp, sent } from '../../test/backend';
import { renderWithProviders } from '../../test/render';
import { Browse } from './Browse';

const route = { name: 'browse' as const, kind: 'mod' as const, project: 'sodium' };

it('shows the project, its gallery and its links', async () => {
  const { user, calls } = renderApp(<Browse route={route} />);
  expect(await screen.findByRole('heading', { name: 'Sodium', level: 1 })).toBeInTheDocument();
  expect(screen.getByText('by jellysquid3')).toBeInTheDocument();
  expect(screen.queryByText('The server needs it too')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Before and after' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('img')).toHaveAttribute('src', expect.stringMatching(/^data:image\//));
  await user.click(within(dialog).getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Source code' }));
  expect(sent(calls, 'open_link')).toEqual([{ url: 'https://github.com/CaffeineMC/sodium' }]);
  await user.click(screen.getByRole('button', { name: 'Back to results' }));
  expect(routeSnapshot()).toEqual({ name: 'browse', kind: 'mod', instance: undefined });
});

it('renders the description without raw HTML or foreign images', async () => {
  const detail: ProjectDetail = {
    ...(projectFx as ProjectDetail),
    serverSide: 'required',
    body: [
      '# Sodium',
      'Text <b>bold</b> <script>alert(1)</script>',
      '[Wiki](https://example.com/wiki) [bad](javascript:alert(1)) [plain](http://example.com)',
      '![shot](https://cdn.modrinth.com/data/x/shot.png) ![tracker](https://i.imgur.com/x.png)',
    ].join('\n\n'),
  };
  const opened: unknown[] = [];
  const { user, container } = renderWithProviders(<Browse route={route} />, {
    ipc: (cmd, args) => {
      if (cmd === 'browse_project') return detail;
      if (cmd === 'browse_image') return 'data:image/png;base64,AAAA';
      if (cmd === 'browse_versions' || cmd === 'browse_installed') return [];
      if (cmd === 'instances_list') return { instances: [], damaged: [] };
      if (cmd === 'open_link') opened.push(args);
      return null;
    },
  });
  expect(await screen.findByText('The server needs it too')).toBeInTheDocument();
  const article = container.querySelector('.markdown')!;
  expect(article.querySelector('b, script')).toBeNull();
  expect(await within(article as HTMLElement).findByRole('img', { name: 'shot' })).toHaveAttribute('src', 'data:image/png;base64,AAAA');
  expect(within(article as HTMLElement).queryByRole('img', { name: 'tracker' })).not.toBeInTheDocument();
  expect(within(article as HTMLElement).getByText('tracker')).toBeInTheDocument();
  expect(within(article as HTMLElement).queryByRole('button', { name: 'bad' })).not.toBeInTheDocument();
  expect(within(article as HTMLElement).queryByRole('button', { name: 'plain' })).not.toBeInTheDocument();
  await user.click(within(article as HTMLElement).getByRole('button', { name: 'Wiki' }));
  expect(opened).toEqual([{ url: 'https://example.com/wiki' }]);
});

function renderDetail(detail: ProjectDetail) {
  return renderWithProviders(<Browse route={route} />, {
    ipc: (cmd) => {
      if (cmd === 'browse_project') return detail;
      if (cmd === 'browse_image') return 'data:image/png;base64,AAAA';
      if (cmd === 'browse_versions' || cmd === 'browse_installed') return [];
      if (cmd === 'instances_list') return { instances: [], damaged: [] };
      return null;
    },
  });
}

it('shows no foreign image through a reference or a link around it', async () => {
  const { container } = renderDetail({
    ...(projectFx as ProjectDetail),
    body: [
      'Reference ![r][ref]',
      '[ref]: https://i.imgur.com/y.png',
      '[![linked](https://i.imgur.com/x.png)](https://example.com)',
    ].join('\n\n'),
  });
  await screen.findByRole('heading', { name: 'Sodium', level: 1 });
  const article = within(container.querySelector('.markdown') as HTMLElement);
  expect(await article.findByRole('button', { name: 'linked' })).toBeInTheDocument();
  expect(article.queryByRole('img')).not.toBeInTheDocument();
  expect(container.querySelector('.markdown img')).toBeNull();
  expect(article.getByText('r')).toBeInTheDocument();
});

it('keeps the footnote label out of sight', async () => {
  const { container } = renderDetail({ ...(projectFx as ProjectDetail), body: 'A claim[^1].\n\n[^1]: The proof.' });
  await screen.findByRole('heading', { name: 'Sodium', level: 1 });
  const label = await waitFor(() => {
    const el = container.querySelector('#footnote-label');
    expect(el).not.toBeNull();
    return el as HTMLElement;
  });
  expect(label).toHaveClass('sr-only');
});

it('names a gallery image without a title by its place in the set', async () => {
  const gallery = [
    { url: 'https://cdn.modrinth.com/data/x/a.png', full: null, title: '', featured: true },
    { url: 'https://cdn.modrinth.com/data/x/b.png', full: null, title: 'Named', featured: false },
  ];
  renderDetail({ ...(projectFx as ProjectDetail), gallery });
  expect(await screen.findByRole('button', { name: 'Image 1 of 2' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Named' })).toBeInTheDocument();
});

it('turns the gallery with the keys beside the picture and the arrow keys, showing the original', async () => {
  const gallery = [
    { url: 'https://cdn.modrinth.com/data/x/a_350.webp', full: 'https://cdn.modrinth.com/data/x/a.png', title: 'First', featured: true },
    { url: 'https://cdn.modrinth.com/data/x/b_350.webp', full: null, title: 'Second', featured: false },
    { url: 'https://cdn.modrinth.com/data/x/c_350.webp', full: null, title: 'Third', featured: false },
  ];
  const asked: string[] = [];
  const { user } = renderWithProviders(<Browse route={route} />, {
    ipc: (cmd, args) => {
      if (cmd === 'browse_project') return { ...(projectFx as ProjectDetail), gallery };
      if (cmd === 'browse_image') {
        asked.push(String((args as { url: string }).url));
        return 'data:image/png;base64,AAAA';
      }
      if (cmd === 'browse_versions' || cmd === 'browse_installed') return [];
      if (cmd === 'instances_list') return { instances: [], damaged: [] };
      return null;
    },
  });
  await user.click(await screen.findByRole('button', { name: 'First' }));
  const dialog = await screen.findByRole('dialog', { name: 'First' });
  await waitFor(() => expect(asked).toContain('https://cdn.modrinth.com/data/x/a.png'));
  expect(within(dialog).getByText('Image 1 of 3')).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Previous image' })).toBeDisabled();
  await user.click(within(dialog).getByRole('button', { name: 'Next image' }));
  expect(screen.getByRole('dialog', { name: 'Second' })).toBeInTheDocument();
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('dialog', { name: 'Third' })).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Next image' })).toBeDisabled();
  await user.keyboard('{ArrowLeft}');
  expect(within(dialog).getByText('Image 2 of 3')).toBeInTheDocument();
});

it('keeps the viewer at the original’s size while it loads, and fetches the neighbours ahead', async () => {
  const gallery = [
    { url: 'https://cdn.modrinth.com/data/x/a_350.webp', full: 'https://cdn.modrinth.com/data/x/a.png', title: 'First', featured: true },
    { url: 'https://cdn.modrinth.com/data/x/b_350.webp', full: 'https://cdn.modrinth.com/data/x/b.png', title: 'Second', featured: false },
  ];
  const asked: string[] = [];
  const { user } = renderWithProviders(<Browse route={route} />, {
    ipc: (cmd, args) => {
      if (cmd === 'browse_project') return { ...(projectFx as ProjectDetail), gallery };
      if (cmd === 'browse_image') {
        const url = String((args as { url: string }).url);
        asked.push(url);
        // The originals never arrive: the viewer has only the thumbnails.
        return url.endsWith('.png') ? new Promise(() => {}) : `data:image/webp;base64,${btoa(url)}`;
      }
      if (cmd === 'browse_versions' || cmd === 'browse_installed') return [];
      if (cmd === 'instances_list') return { instances: [], damaged: [] };
      return null;
    },
  });
  const open = await screen.findByRole('button', { name: 'First' });
  const thumb = await waitFor(() => {
    const img = open.querySelector('img');
    expect(img).not.toBeNull();
    return img as HTMLImageElement;
  });
  Object.defineProperty(thumb, 'naturalWidth', { value: 350 });
  Object.defineProperty(thumb, 'naturalHeight', { value: 197 });
  fireEvent.load(thumb);
  await user.click(open);
  const dialog = await screen.findByRole('dialog', { name: 'First' });
  // Sized as a picture of the original's shape and many times the thumbnail's size would be, so it doesn't grow later.
  const sizer = dialog.querySelector('img.gallery-sizer');
  expect(sizer).not.toBeNull();
  expect(decodeURIComponent(sizer!.getAttribute('src')!)).toContain("width='3500' height='1970'");
  expect(dialog.querySelector('img[data-loading]')).not.toBeNull();
  await waitFor(() => expect(asked).toContain('https://cdn.modrinth.com/data/x/b.png'));
});
