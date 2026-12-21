import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { openPanelOf } from './settingsPanels';
import { SettingsTabs, type SettingsTab } from './SettingsTabs';

/** The page's width as the tabs measure it: jsdom lays nothing out, so it is given by hand. */
let width = 700;
const resizes: (() => void)[] = [];
vi.stubGlobal(
  'ResizeObserver',
  class {
    constructor(private fire: () => void) {
      resizes.push(() => this.fire());
    }
    observe() {}
    disconnect() {}
  },
);
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width });
const resize = (to: number) =>
  act(() => {
    width = to;
    resizes.forEach((fire) => fire());
  });
afterEach(() => {
  width = 700;
  resizes.length = 0;
});

const TABS: SettingsTab[] = [
  { id: 'general', label: 'General', hint: 'Language and folders.', content: <input aria-label="Name" /> },
  { id: 'memory', label: 'Memory', hint: 'How much it uses.', content: <input aria-label="Memory" /> },
  { id: 'about', label: 'About', hint: 'Version and licence.', content: <p>Free software</p>, narrowOnly: true },
];
const tabs = () => within(screen.getByRole('tablist'));

it('shows one part at a time under a row of tabs, each with its title and what it holds', async () => {
  render(<SettingsTabs label="Settings" tabs={TABS} />);
  expect(tabs().getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['General', 'Memory', 'About']);
  expect(tabs().getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true');
  const general = screen.getByRole('tabpanel', { name: 'General' });
  expect(within(general).getByRole('heading', { name: 'General' })).toBeInTheDocument();
  expect(within(general).getByText('Language and folders.')).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Memory' })).toBeNull();

  await userEvent.click(tabs().getByRole('tab', { name: 'Memory' }));
  expect(tabs().getByRole('tab', { name: 'Memory' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('textbox', { name: 'Memory' })).toBeVisible();
  expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
});

it('keeps every part on the page while hidden, so what was typed in one stays when another is open', async () => {
  render(<SettingsTabs label="Settings" tabs={TABS} />);
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Steve');
  await userEvent.click(tabs().getByRole('tab', { name: 'Memory' }));
  await userEvent.click(tabs().getByRole('tab', { name: 'General' }));
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Steve');
});

it('moves between tabs with the arrow keys, as a row of tabs does', async () => {
  render(<SettingsTabs label="Settings" tabs={TABS} />);
  tabs().getByRole('tab', { name: 'General' }).focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(tabs().getByRole('tab', { name: 'Memory' })).toHaveFocus();
  expect(tabs().getByRole('tab', { name: 'Memory' })).toHaveAttribute('aria-selected', 'true');
  await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
  expect(tabs().getByRole('tab', { name: 'About' })).toHaveFocus();
  // Only the chosen tab is a stop for Tab; the arrows reach the others.
  expect(tabs().getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([-1, -1, 0]);
});

it('opens on the part it is asked to', () => {
  render(<SettingsTabs label="Settings" tabs={TABS} initial="memory" />);
  expect(tabs().getByRole('tab', { name: 'Memory' })).toHaveAttribute('aria-selected', 'true');
});

it('opens the part holding a field something wants to show, at once', () => {
  render(<SettingsTabs label="Settings" tabs={TABS} />);
  const memory = screen.getByRole('textbox', { name: 'Memory', hidden: true });
  act(() => openPanelOf(memory));
  expect(memory).toBeVisible();
  expect(tabs().getByRole('tab', { name: 'Memory' })).toHaveAttribute('aria-selected', 'true');
});

it('on a wide page, holds the side plate beside the parts and drops the parts only a narrow page needs', () => {
  width = 1200;
  render(<SettingsTabs label="Settings" tabs={TABS} aside={<p>Perland Launcher</p>} asideWideOnly />);
  expect(tabs().getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['General', 'Memory']);
  expect(screen.getByRole('complementary')).toHaveTextContent('Perland Launcher');
  expect(screen.queryByText('Free software')).toBeNull();

  // Narrower, the plate goes and its part comes back as a tab.
  resize(800);
  expect(screen.queryByRole('complementary')).toBeNull();
  expect(tabs().getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['General', 'Memory', 'About']);
});

it('falls back to the first part when the one open stops being offered', async () => {
  render(<SettingsTabs label="Settings" tabs={TABS} aside={<p>Perland Launcher</p>} asideWideOnly />);
  await userEvent.click(tabs().getByRole('tab', { name: 'About' }));
  resize(1200);
  expect(tabs().getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tabpanel', { name: 'General' })).toBeVisible();
});

it('keeps a plate that is always wanted at every width, and the footer under the parts', () => {
  render(<SettingsTabs label="Settings" tabs={TABS.slice(0, 2)} aside={<button type="button">Save</button>} footer={<p>Saved</p>} />);
  expect(within(screen.getByRole('complementary')).getByRole('button', { name: 'Save' })).toBeInTheDocument();
  resize(1300);
  expect(within(screen.getByRole('complementary')).getByRole('button', { name: 'Save' })).toBeInTheDocument();
  expect(screen.getByText('Saved')).toBeInTheDocument();
});

it('marks its tabs as an index, so Go to finds a part itself and never its tab', () => {
  render(<SettingsTabs label="Settings" tabs={TABS} />);
  expect(screen.getByRole('tablist')).toHaveAttribute('data-jump-index');
  fireEvent.click(tabs().getByRole('tab', { name: 'About' }));
  expect(screen.getByText('Free software')).toBeVisible();
});
