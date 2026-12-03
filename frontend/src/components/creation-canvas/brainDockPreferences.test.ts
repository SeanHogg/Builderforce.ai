import { afterEach, describe, expect, it } from 'vitest';
import {
  BRAIN_DOCK_STORAGE_KEY,
  DEFAULT_BRAIN_DOCK_PREFERENCES,
  readBrainDockPreferences,
  sanitizeBrainDockPreferences,
} from './brainDockPreferences';

afterEach(() => { window.localStorage.clear(); });

describe('brain dock preferences — which edge the Brain claims', () => {
  it('regression: docks LEFT by default, open and slim', () => {
    expect(DEFAULT_BRAIN_DOCK_PREFERENCES).toMatchObject({ mode: 'docked', side: 'left', size: 'slim', open: true });
    expect(readBrainDockPreferences().side).toBe('left');
  });

  it('regression: keeps a saved RIGHT choice — only a missing side falls to the default', () => {
    window.localStorage.setItem(BRAIN_DOCK_STORAGE_KEY, JSON.stringify({ ...DEFAULT_BRAIN_DOCK_PREFERENCES, side: 'right' }));
    expect(readBrainDockPreferences().side).toBe('right');
    expect(sanitizeBrainDockPreferences({ mode: 'docked' }).side).toBe('left');
    expect(sanitizeBrainDockPreferences({ side: 'sideways' }).side).toBe('left');
    expect(sanitizeBrainDockPreferences(null).side).toBe('left');
  });

  it('keeps a saved LEFT choice', () => {
    expect(sanitizeBrainDockPreferences({ side: 'left' }).side).toBe('left');
  });
});
