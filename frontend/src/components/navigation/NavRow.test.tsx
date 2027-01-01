import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NavRow } from './NavRow';

const ROW = { href: '/finance', icon: 'billing', label: 'Money' };

describe('NavRow', () => {
  it('is a link that says when it is the open page', () => {
    const { rerender } = render(<NavRow {...ROW} active={false} />);
    expect(screen.getByRole('link', { name: 'Money' })).toHaveAttribute('href', '/finance');
    expect(screen.getByRole('link')).not.toHaveAttribute('aria-current');
    rerender(<NavRow {...ROW} active />);
    expect(screen.getByRole('link')).toHaveAttribute('aria-current', 'page');
  });

  it('is no link at all while it is locked, and says why', () => {
    render(<NavRow {...ROW} active={false} lockedHint="Sign in to use this" />);
    expect(screen.queryByRole('link')).toBeNull();
    const row = screen.getByTitle('Sign in to use this');
    expect(row).toHaveAttribute('aria-disabled', 'true');
    expect(row).toHaveTextContent('Money');
  });
});
