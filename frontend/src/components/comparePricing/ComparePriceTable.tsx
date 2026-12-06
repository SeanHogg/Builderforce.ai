import type { PriceModel } from '@/lib/comparePricing/priceModel';
import styles from './ComparePriceTable.module.css';

/**
 * The price comparison table, data in. Presentational: no hook, no catalog, no
 * request. `ComparePricing` feeds it a `PriceModel` built from Builderforce's
 * live pricing documents and the researched competitor rows, so every surface
 * that mounts it (a leaf page, an arena tab, `/pricing`, a blog post) renders
 * the same cells.
 *
 * The table scrolls sideways inside its own card and the row-label column stays
 * pinned, so a value is never read without its row at 360 px. Tokens only, so
 * it reads in both themes. Each vendor cell carries its own "checked {date},
 * source" line.
 *
 * Self-gating: no rows renders nothing rather than an empty shell.
 */
export interface ComparePriceTableProps {
  /** Unique per document: an arena tab and a blog embed can share a page. */
  headingId: string;
  heading: string;
  /** Header of the row-label column. */
  featureHeader: string;
  model: PriceModel;
  /** Closing note under the table. */
  footnote?: string;
}

export default function ComparePriceTable({ headingId, heading, featureHeader, model, footnote }: ComparePriceTableProps) {
  if (!model.columns.length || !model.rows.length) return null;

  return (
    <section className={styles.card} aria-labelledby={headingId} data-testid="compare-price-table">
      <h3 id={headingId} className={styles.title}>{heading}</h3>
      <div className={styles.scroll} tabIndex={0}>
        <table className={styles.table}>
          <caption className="sr-only">{heading}</caption>
          <thead>
            <tr>
              <th scope="col">{featureHeader}</th>
              {model.columns.map((column) => (
                <th scope="col" key={column.key} className={column.isUs ? styles.us : undefined}>{column.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {model.rows.map((row) => (
              <tr key={row.id} data-row={row.id}>
                <th scope="row" className={styles.rowLabel}>{row.label}</th>
                {row.cells.map((cell, index) => (
                  <td key={model.columns[index]!.key} className={model.columns[index]!.isUs ? styles.us : undefined}>
                    <span className={cell.missing ? styles.muted : undefined}>{cell.text}</span>
                    {cell.note && <span className={styles.note}>{cell.note}</span>}
                    {cell.source && (
                      <span className={styles.source}>
                        {cell.source.checked},{' '}
                        <a href={cell.source.href} target="_blank" rel="noopener noreferrer nofollow" aria-label={cell.source.linkLabel}>
                          {cell.source.linkText}
                        </a>
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footnote && <p className={styles.footnote}>{footnote}</p>}
    </section>
  );
}
