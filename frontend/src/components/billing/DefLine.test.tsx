import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DefLine } from './DefLine';

describe('DefLine', () => {
  it('renders the label as a term and the value as its definition', () => {
    const html = renderToStaticMarkup(<dl><DefLine label="Balance" value="$5.00" /></dl>);
    expect(html).toContain('<dt');
    expect(html).toContain('Balance');
    expect(html).toContain('$5.00');
  });

  it('regression: strong bolds the figure and ruled underlines the line, as the two callers each had', () => {
    const plain = renderToStaticMarkup(<dl><DefLine label="a" value="b" /></dl>);
    expect(plain).toContain('font-weight:400');
    expect(plain).not.toContain('border-bottom');
    const emphasised = renderToStaticMarkup(<dl><DefLine label="a" value="b" strong ruled /></dl>);
    expect(emphasised).toContain('font-weight:700');
    expect(emphasised).toContain('border-bottom:1px solid var(--border-subtle)');
  });
});
