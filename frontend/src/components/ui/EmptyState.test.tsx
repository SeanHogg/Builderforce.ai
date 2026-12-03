import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from './EmptyState';

afterEach(cleanup);

describe('EmptyState', () => {
  it('draws the title, description and whatever action node the caller passes', () => {
    render(<EmptyState title="Nothing yet" description="Add one" actions={<button type="button">Do it</button>} />);
    expect(screen.getByRole('heading', { name: 'Nothing yet' })).toBeInTheDocument();
    expect(screen.getByText('Add one')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Do it' })).toBeInTheDocument();
  });

  it('regression: it is a leaf primitive — no actions slot is drawn when none is given', () => {
    const { container } = render(<EmptyState title="Nothing yet" />);
    expect(container.querySelector('.ui-empty-state__actions')).toBeNull();
  });
});
