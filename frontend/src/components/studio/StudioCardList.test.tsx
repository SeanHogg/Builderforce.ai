import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StudioCardList, type StudioCard } from './StudioCardList';

const many = (n: number): StudioCard[] => Array.from({ length: n }, (_, i) => ({
  key: `k${i}`, href: `/studio/k${i}`, title: `App ${i}`, updatedAt: new Date(2026, 10, 1, 0, i).toISOString(),
}));

describe('StudioCardList', () => {
  it('regression: the count badge is the number of cards rendered, never more than the grid shows', () => {
    render(<StudioCardList id="t" title="Apps" cards={many(15)} showCount />);
    const rendered = screen.getAllByRole('listitem').length;
    expect(rendered).toBe(12);
    expect(screen.getByRole('heading', { name: 'Apps' }).parentElement).toHaveTextContent(String(rendered));
    expect(screen.getByRole('heading', { name: 'Apps' }).parentElement).not.toHaveTextContent('15');
  });

  it('draws no badge unless asked', () => {
    render(<StudioCardList id="t" title="Apps" cards={many(3)} />);
    expect(screen.getByRole('heading', { name: 'Apps' }).parentElement).not.toHaveTextContent('3');
  });

  it('renders nothing for an empty list with no empty text, and the empty text when a filter emptied it', () => {
    const { container, rerender } = render(<StudioCardList id="t" title="Apps" cards={[]} showCount />);
    expect(container).toBeEmptyDOMElement();
    rerender(<StudioCardList id="t" title="Apps" cards={[]} showCount emptyText="Nothing here" />);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
  });
});
