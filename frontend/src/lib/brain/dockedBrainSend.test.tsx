// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DockedBrainProvider, useDockedBrain } from './dockedBrain';

function Asker() {
  const docked = useDockedBrain();
  return <button onClick={() => docked?.ask('fix it')}>ask</button>;
}

describe('DockedBrainProvider send', () => {
  it('regression: ask sends through the supplied send path and reveals (canvas has no docked composer)', () => {
    const reveal = vi.fn();
    const send = vi.fn();
    render(<DockedBrainProvider reveal={reveal} send={send}><Asker /></DockedBrainProvider>);
    fireEvent.click(screen.getByRole('button'));
    expect(send).toHaveBeenCalledWith('fix it');
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  it('regression: without send, ask still goes to the registered composer', () => {
    const reveal = vi.fn();
    const composerSend = vi.fn();
    function Register() {
      const docked = useDockedBrain();
      docked?.registerComposer({ seed: vi.fn(), send: composerSend });
      return null;
    }
    render(<DockedBrainProvider reveal={reveal}><Register /><Asker /></DockedBrainProvider>);
    fireEvent.click(screen.getByRole('button'));
    expect(composerSend).toHaveBeenCalledWith('fix it');
    expect(reveal).toHaveBeenCalled();
  });
});
