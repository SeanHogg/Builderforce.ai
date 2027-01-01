// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedControl } from './SegmentedControl';

const OPTIONS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta', icon: 'sun' as const },
  { value: 'c', label: 'Gamma' },
];

describe('SegmentedControl', () => {
  it('renders a labelled group with one pressed button per option', () => {
    render(<SegmentedControl options={OPTIONS} value="b" onChange={vi.fn()} ariaLabel="Pick one" />);
    const group = screen.getByRole('group', { name: 'Pick one' });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent)).toEqual(['Beta']);
  });

  it('reports the chosen value on click', () => {
    const onChange = vi.fn();
    render(<SegmentedControl options={OPTIONS} value="a" onChange={onChange} ariaLabel="Pick one" />);
    fireEvent.click(screen.getByRole('button', { name: 'Gamma' }));
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('draws an icon only for options that name one', () => {
    render(<SegmentedControl options={OPTIONS} value="a" onChange={vi.fn()} ariaLabel="Pick one" />);
    expect(screen.getByRole('button', { name: 'Beta' }).querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Alpha' }).querySelector('svg')).toBeNull();
  });

  it('regression: an option with an icon shows its text only while chosen; one without an icon always does', () => {
    const { rerender } = render(<SegmentedControl options={OPTIONS} value="a" onChange={vi.fn()} ariaLabel="Pick one" />);
    const beta = screen.getByRole('button', { name: 'Beta' });
    expect(beta).not.toHaveAttribute('data-shown');
    expect(beta).toHaveAttribute('title', 'Beta');
    expect(screen.getByRole('button', { name: 'Gamma' })).toHaveAttribute('data-shown', 'true');
    rerender(<SegmentedControl options={OPTIONS} value="b" onChange={vi.fn()} ariaLabel="Pick one" />);
    expect(beta).toHaveAttribute('data-shown', 'true');
  });
});
