import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { UsageCard, UsageFigure, UsageLabel, UsageRow, UsageRows, UsageStat } from './UsageParts';

describe('UsageParts', () => {
  it('renders a card with its title, aside and content', () => {
    render(<UsageCard title="By model" aside="est. $1"><span>body</span></UsageCard>);
    expect(screen.getByText('By model')).toBeInTheDocument();
    expect(screen.getByText('est. $1')).toBeInTheDocument();
    expect(screen.getByText('body')).toBeInTheDocument();
  });

  it('omits the aside when there is none', () => {
    const { container } = render(<UsageCard title="Only title"><span>x</span></UsageCard>);
    // The header row holds the title and nothing else: no empty aside slot.
    const header = screen.getByText('Only title').parentElement!;
    expect(header.children).toHaveLength(1);
    expect(container.textContent).toBe('Only titlex');
  });

  it('lays a row out as a label followed by its figures, all on theme tokens', () => {
    const { container } = render(
      <UsageRows>
        <UsageRow>
          <UsageLabel mono>gpt</UsageLabel>
          <UsageFigure color="var(--cyan-bright)">3 tok</UsageFigure>
        </UsageRow>
      </UsageRows>,
    );
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,6}|rgba?\(/i);
    expect(screen.getByText('gpt')).toHaveStyle({ fontFamily: 'var(--font-mono)' });
    expect(screen.getByText('3 tok')).toHaveStyle({ color: 'var(--cyan-bright)' });
  });

  it('shows a stat as a label over a figure in the given colour', () => {
    render(<UsageStat label="Input" value="1.2K" color="var(--coral-bright)" size={15} labelSize={10} />);
    expect(screen.getByText('Input')).toBeInTheDocument();
    expect(screen.getByText('1.2K')).toHaveStyle({ color: 'var(--coral-bright)', fontSize: '15px' });
  });
});
