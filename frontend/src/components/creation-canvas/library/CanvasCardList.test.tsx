import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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

  it('keeps older drafts reachable across views and clamps the page after deletion', () => {
    const cards = many(13);
    const { rerender } = render(<CanvasCardList id="t" title="Apps" cards={cards} paginate />);
    expect(screen.queryByText('App 0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'common.pagination.next' }));
    expect(screen.getByText('App 0')).toBeInTheDocument();
    rerender(<CanvasCardList id="t" title="Apps" cards={cards} paginate view="table" />);
    expect(screen.getByRole('link', { name: 'App 0' })).toBeInTheDocument();
    rerender(<CanvasCardList id="t" title="Apps" cards={cards.slice(1)} paginate view="table" />);
    expect(screen.getAllByRole('link')).toHaveLength(12);
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('renders nothing for an empty list with no empty text, and the empty text when a filter emptied it', () => {
    const { container, rerender } = render(<CanvasCardList id="t" title="Apps" cards={[]} showCount />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CanvasCardList id="t" title="Apps" cards={[]} showCount emptyText="Nothing here" />);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
  });

  it('renders the List view as a table, one row per card, and asks each card for its actions once', () => {
    const renderActions = vi.fn(() => null);
    render(<CanvasCardList id="t" title="Apps" cards={many(3)} view="table" renderActions={renderActions} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getAllByRole('row')).toHaveLength(4); // header + 3
    expect(screen.getAllByRole('columnheader')).toHaveLength(4);
    expect(renderActions).toHaveBeenCalledTimes(3);
  });

  it('asks each card for its actions once in the card view too', () => {
    const renderActions = vi.fn(() => null);
    render(<CanvasCardList id="t" title="Apps" cards={many(3)} renderActions={renderActions} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getAllByRole('link')[0].parentElement?.childElementCount).toBe(1);
    expect(renderActions).toHaveBeenCalledTimes(3);
  });
});
