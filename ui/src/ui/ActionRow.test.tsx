import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { FormActions, SaveBar } from './ActionRow';

it('keeps a save bar on screen, solid and centred, so its note and key read as one', () => {
  render(<SaveBar data-testid="bar"><button>Save</button></SaveBar>);
  const bar = screen.getByTestId('bar');
  expect(bar).toHaveClass('sticky', 'bottom-0', 'bg-ground', 'justify-center');
  // A little wider than the form on both sides, so the band reads as the screen's own bar.
  expect(bar).toHaveClass('-mx-6', 'px-6');
});

it('ends a form with its actions after a separator, not stuck over the form', () => {
  render(<FormActions data-testid="row"><button>Create</button></FormActions>);
  const row = screen.getByTestId('row');
  expect(row).not.toHaveClass('sticky');
  expect(row).not.toHaveClass('bg-ground');
  expect(row).toHaveClass('form-actions', 'justify-end');
});

it('takes extra classes for a row that wraps or aligns its own way', () => {
  render(<SaveBar data-testid="bar" className="flex-wrap"><button>Save</button></SaveBar>);
  expect(screen.getByTestId('bar')).toHaveClass('flex-wrap');
});
