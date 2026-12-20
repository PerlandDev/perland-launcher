import { afterEach, expect, it, vi } from 'vitest';
import { watchFill } from './watchFill';

afterEach(() => {
  document.body.innerHTML = '';
});

/** The Profile's grid: the medals card in one column, the accounts list in the other. */
function grid() {
  document.body.innerHTML = `
    <div class="profile-grid">
      <div class="profile-col"><section id="accounts"><ul><li>A</li><li>B</li><li>C</li><li>D</li></ul></section></div>
      <div class="profile-col"><section id="medals"><ul><li data-more="latest">M</li></ul></section></div>
    </div>`;
  return { medals: document.getElementById('medals')!, accounts: document.querySelector('#accounts ul')! };
}

it('fills the card again when the column beside it changes what it lists (a page of accounts)', async () => {
  const { medals, accounts } = grid();
  const fill = vi.fn();
  const stop = watchFill(medals, fill);
  accounts.replaceChildren(document.createElement('li'));
  await vi.waitFor(() => expect(fill).toHaveBeenCalledTimes(1));
  stop();
});

it('does not fill again for its own rows being shown or hidden, so filling never loops', async () => {
  const { medals } = grid();
  const fill = vi.fn();
  const stop = watchFill(medals, fill);
  medals.querySelector('li')!.hidden = true;
  medals.style.minHeight = '400px';
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fill).not.toHaveBeenCalled();
  stop();
});

it('stops watching once stopped', async () => {
  const { medals, accounts } = grid();
  const fill = vi.fn();
  watchFill(medals, fill)();
  accounts.replaceChildren();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fill).not.toHaveBeenCalled();
});
