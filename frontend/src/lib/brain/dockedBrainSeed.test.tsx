// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DockedBrainProvider, useDockedBrain } from './dockedBrain';

function Seeder() {
  const docked = useDockedBrain();
  return <button onClick={() => docked?.seedComposer('where?')}>seed</button>;
}

describe('DockedBrainProvider seed', () => {
  it('regression: with no registered composer, seedComposer hands the text to the supplied seed and reveals', () => {
    const reveal = vi.fn();
    const seed = vi.fn();
    render(<DockedBrainProvider reveal={reveal} seed={seed}><Seeder /></DockedBrainProvider>);
    fireEvent.click(screen.getByRole('button'));
    expect(seed).toHaveBeenCalledWith('where?');
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  it('regression: a registered docked composer still wins over the supplied seed', () => {
    const reveal = vi.fn();
    const seed = vi.fn();
    const composerSeed = vi.fn();
    function Register() {
      const docked = useDockedBrain();
      docked?.registerComposer({ seed: composerSeed, send: vi.fn() });
      return null;
    }
    render(<DockedBrainProvider reveal={reveal} seed={seed}><Register /><Seeder /></DockedBrainProvider>);
    fireEvent.click(screen.getByRole('button'));
    expect(composerSeed).toHaveBeenCalledWith('where?');
    expect(seed).not.toHaveBeenCalled();
  });

  it('regression: with neither a composer nor a seed it still reveals, as before', () => {
    const reveal = vi.fn();
    render(<DockedBrainProvider reveal={reveal}><Seeder /></DockedBrainProvider>);
    fireEvent.click(screen.getByRole('button'));
    expect(reveal).toHaveBeenCalledTimes(1);
  });
});
