// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CanvasAppCard } from './CanvasAppCard';
import type { CanvasCard } from './CanvasCardList';

const card = (over: Partial<CanvasCard> = {}): CanvasCard => ({
  key: 'a', href: '/create/a', title: 'alpha app', updatedAt: '2026-11-01T10:00:00Z', stage: 'make', ...over,
});

describe('CanvasAppCard', () => {
  it('links to the board, with its name and a capitalised initial', () => {
    render(<CanvasAppCard card={card()} />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/create/a');
    expect(link).toHaveTextContent('alpha app');
    expect(link).toHaveTextContent('A');
  });

  it('shows the arc stage chip and the stage hue', () => {
    render(<CanvasAppCard card={card({ stage: 'run' })} />);
    expect(screen.getByText('nav.stage.run')).toBeInTheDocument();
    expect(screen.getByRole('link').parentElement?.getAttribute('style')).toContain('--stage-run');
  });

  it('draws neither chip nor hue for a card with no stage (a durable project)', () => {
    render(<CanvasAppCard card={card({ stage: undefined })} />);
    expect(screen.queryByText(/^nav\.stage\./)).toBeNull();
    expect(screen.getByRole('link').parentElement?.getAttribute('style')).toBeNull();
  });

  it('says when it is held on this device', () => {
    render(<CanvasAppCard card={card({ availableOffline: true })} />);
    expect(screen.getByText('canvasLibrary.availableOffline')).toBeInTheDocument();
  });

  it('marks a board never saved to a workspace', () => {
    render(<CanvasAppCard card={card({ pendingSave: true })} />);
    expect(screen.getByText('canvasLibrary.pendingBadge')).toBeInTheDocument();
  });

  it('draws its actions at the base of the card, outside the link', () => {
    render(<CanvasAppCard card={card()} actions={<button type="button">Rename</button>} />);
    const action = screen.getByRole('button', { name: 'Rename' });
    expect(screen.getByRole('link').contains(action)).toBe(false);
    expect(screen.getByRole('link').parentElement?.contains(action)).toBe(true);
  });

  it('omits the edited line with no timestamp', () => {
    render(<CanvasAppCard card={card({ updatedAt: null })} />);
    expect(screen.getByRole('link').textContent).not.toContain('canvasLibrary.home.edited');
  });
});
