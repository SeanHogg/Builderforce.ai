import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PriceModel } from '@/lib/comparePricing/priceModel';
import ComparePriceTable from './ComparePriceTable';

/** A model with fixture words and numbers: the table must show what it is handed, nothing else. */
const MODEL: PriceModel = {
  columns: [
    { key: 'builderforce', label: 'Us', isUs: true },
    { key: 'acme', label: 'Acme', isUs: false },
    { key: 'zed', label: 'Zed', isUs: false },
  ],
  rows: [
    {
      id: 'entry',
      label: 'Entry price',
      cells: [
        { text: 'fixture-us-price', note: 'fixture-yearly' },
        { text: 'fixture-acme-price', source: { checked: 'Checked on fixture-day', href: 'https://acme.example/pricing', linkText: 'Source', linkLabel: 'Acme pricing source' } },
        { text: '—', missing: true },
      ],
    },
    { id: 'terms', label: 'Terms', cells: [{ text: '—', missing: true }, { text: 'fixture-terms' }, { text: '—', missing: true }] },
  ],
};

const render_ = (model: PriceModel = MODEL) => render(
  <ComparePriceTable headingId="h" heading="Heading" featureHeader="Price" model={model} footnote="Closing note" />,
);

describe('ComparePriceTable', () => {
  it('renders a column per model column and a row per model row', () => {
    render_();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Price', 'Us', 'Acme', 'Zed']);
    expect(screen.getByRole('rowheader', { name: 'Entry price' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Terms' })).toBeInTheDocument();
  });

  it('shows the cell text, its note and the Builderforce value from the model', () => {
    render_();
    const row = screen.getByRole('rowheader', { name: 'Entry price' }).closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('fixture-us-price');
    expect(row).toHaveTextContent('fixture-yearly');
    expect(row).toHaveTextContent('fixture-acme-price');
  });

  it('puts a "checked, source" footnote with the vendor link on a vendor cell', () => {
    render_();
    const link = screen.getByRole('link', { name: 'Acme pricing source' });
    expect(link).toHaveAttribute('href', 'https://acme.example/pricing');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(link.parentElement).toHaveTextContent('Checked on fixture-day');
    // Only the cell that carries a sourced number has the footnote.
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('shows an absent value as a dash', () => {
    render_();
    const row = screen.getByRole('rowheader', { name: 'Terms' }).closest('tr') as HTMLElement;
    expect(within(row).getAllByText('—')).toHaveLength(2);
  });

  it('is labelled by its heading and carries the closing note', () => {
    render_();
    expect(screen.getByRole('region', { name: 'Heading' })).toBeInTheDocument();
    expect(screen.getByText('Closing note')).toBeInTheDocument();
  });

  it('keeps the table inside a focusable horizontal scroller so a narrow screen can pan it', () => {
    const { container } = render_();
    const scroller = container.querySelector('table')!.parentElement!;
    expect(scroller).toHaveAttribute('tabindex', '0');
  });

  it('renders nothing for a model with no rows or no columns', () => {
    const { container } = render_({ columns: MODEL.columns, rows: [] });
    expect(container).toBeEmptyDOMElement();
    const empty = render_({ columns: [], rows: MODEL.rows });
    expect(empty.container).toBeEmptyDOMElement();
  });
});
