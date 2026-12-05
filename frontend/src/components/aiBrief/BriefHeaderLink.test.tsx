import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BriefHeaderLink } from './BriefHeaderLink';

describe('BriefHeaderLink', () => {
  it('regression: always links the blog header to the brief, with no issue required', () => {
    render(<BriefHeaderLink />);
    expect(screen.getByText(/aiBrief\.title/).closest('a')?.getAttribute('href')).toBe('/blog/brief');
  });
});
