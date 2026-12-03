// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StudioAppCard } from './StudioAppCard';
import type { StudioCard } from './StudioCardList';

const card = (over: Partial<StudioCard> = {}): StudioCard => ({
  key: 'a', href: '/studio/a', title: 'alpha app', updatedAt: '2026-11-01T10:00:00Z', stage: 'make', ...over,
});

describe('StudioAppCard', () => {
  it('links to the board, with its name and a capitalised initial', () => {
    render(<StudioAppCard card={card()} />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/studio/a');
    expect(link).toHaveTextContent('alpha app');
    expect(link).toHaveTextContent('A');
  });

  it('shows the arc stage chip and the stage hue', () => {
    render(<StudioAppCard card={card({ stage: 'run' })} />);
    expect(screen.getByText('nav.stage.run')).toBeInTheDocument();
    expect(screen.getByRole('link').getAttribute('style')).toContain('--stage-run');
  });

  it('draws neither chip nor hue for a card with no stage (a durable project)', () => {
    render(<StudioAppCard card={card({ stage: undefined })} />);
    expect(screen.queryByText(/^nav\.stage\./)).toBeNull();
    expect(screen.getByRole('link').getAttribute('style')).toBeNull();
  });

  it('says when it is held on this device', () => {
    render(<StudioAppCard card={card({ availableOffline: true })} />);
    expect(screen.getByText('studio.library.availableOffline')).toBeInTheDocument();
  });

  it('omits the edited line with no timestamp', () => {
    render(<StudioAppCard card={card({ updatedAt: null })} />);
    expect(screen.getByRole('link').textContent).not.toContain('studio.home.edited');
  });
});
