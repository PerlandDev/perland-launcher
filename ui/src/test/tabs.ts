import { fireEvent, screen } from '@testing-library/react';

/** Opens a settings page's part by its tab, once the page has drawn it. */
export async function openTab(name: string | RegExp) {
  fireEvent.click(await screen.findByRole('tab', { name }));
}
