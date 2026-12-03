import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AskBrainButton } from './AskBrainButton';

const h = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock('@/lib/brain/useAskBrain', () => ({ useAskBrain: () => h.ask }));

afterEach(() => {
  cleanup();
  h.ask.mockClear();
});

describe('AskBrainButton', () => {
  it('calls ask with its request when clicked', () => {
    const request = { label: 'Row', prompt: 'Fix this' };
    render(<AskBrainButton ask={request}>Fix with the Brain</AskBrainButton>);
    fireEvent.click(screen.getByRole('button', { name: /Fix with the Brain/ }));
    expect(h.ask).toHaveBeenCalledTimes(1);
    expect(h.ask).toHaveBeenCalledWith(request);
  });

  it('regression: the click does not reach a clickable row around it', () => {
    const onRow = vi.fn();
    render(
      <div onClick={onRow} role="presentation">
        <AskBrainButton ask={{ label: 'Row' }}>Ask</AskBrainButton>
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Ask/ }));
    expect(h.ask).toHaveBeenCalled();
    expect(onRow).not.toHaveBeenCalled();
  });
});
