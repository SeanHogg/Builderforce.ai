import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CanvasCardList, type CanvasCard } from './CanvasCardList';

const many = (n: number): CanvasCard[] => Array.from({ length: n }, (_, i) => ({
  key: `k${i}`, href: `/create/k${i}`, title: `App ${i}`, updatedAt: new Date(2026, 10, 1, 0, i).toISOString(),
}));

describe('CanvasCardList', () => {
  it('regression: the count badge is the number of cards rendered, never more than the grid shows', () => {
    render(<CanvasCardList id="t" title="Apps" cards={many(15)} showCount />);
    const rendered = screen.getAllByRole('listitem').length;
    expect(rendered).toBe(12);
    expect(screen.getByRole('heading', { name: 'Apps' }).parentElement).toHaveTextContent(String(rendered));
    expect(screen.getByRole('heading', { name: 'Apps' }).parentElement).not.toHaveTextContent('15');
  });

  it('draws no badge unless asked', () => {
    render(<CanvasCardList id="t" title="Apps" cards={many(3)} />);
    expect(screen.getByRole('heading', { name: 'Apps' }).parentElement).not.toHaveTextContent('3');
  });

  it('renders nothing for an empty list with no empty text, and the empty text when a filter emptied it', () => {
    const { container, rerender } = render(<CanvasCardList id="t" title="Apps" cards={[]} showCount />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CanvasCardList id="t" title="Apps" cards={[]} showCount emptyText="Nothing here" />);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
  });
});
