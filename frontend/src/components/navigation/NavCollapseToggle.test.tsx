// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NavCollapseToggle } from './NavCollapseToggle';

describe('NavCollapseToggle', () => {
  it('offers to collapse an open rail and reports it expanded', () => {
    render(<NavCollapseToggle collapsed={false} onToggle={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'nav.collapseSidebar' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('aria-keyshortcuts', 'M Control+B Meta+B [');
  });

  it('offers to expand a collapsed rail and reports it collapsed', () => {
    render(<NavCollapseToggle collapsed onToggle={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'nav.expandSidebar' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('calls onToggle on click', () => {
    const onToggle = vi.fn();
    render(<NavCollapseToggle collapsed={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('regression: the tooltip hint uses the device modifier, not a hard-coded Ctrl', () => {
    render(<NavCollapseToggle collapsed={false} onToggle={vi.fn()} />);
    expect(screen.getByRole('tooltip').textContent).toMatch(/^nav\.collapseSidebar · M · (Ctrl|⌘) B$/);
  });
});
