import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EVIDENCE_LEVELS } from '@builderforce/ai-brief-contract';
import { EvidenceBadge } from './EvidenceBadge';

describe('EvidenceBadge', () => {
  it.each(EVIDENCE_LEVELS)('labels %s in text, not by colour alone', (level) => {
    render(<EvidenceBadge evidence={level} />);
    expect(screen.getByText(`aiBrief.evidence.${level}`)).toBeTruthy();
  });

  it('regression: verified and claim carry different text and different glyphs', () => {
    const verified = render(<EvidenceBadge evidence="verified" />).container.textContent;
    const claim = render(<EvidenceBadge evidence="claim" />).container.textContent;
    expect(verified).not.toBe(claim);
    expect(verified).toContain('✓');
    expect(claim).not.toContain('✓');
  });
});
