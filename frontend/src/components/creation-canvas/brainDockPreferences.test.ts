import { afterEach, describe, expect, it } from 'vitest';
import {
  BRAIN_DOCK_STORAGE_KEY,
  DEFAULT_BRAIN_DOCK_PREFERENCES,
  readBrainDockPreferences,
  sanitizeBrainDockPreferences,
} from './brainDockPreferences';

afterEach(() => { window.localStorage.clear(); });

describe('brain dock preferences — which edge the Brain claims', () => {
  it('regression: docks RIGHT by default, shut and slim', () => {
    expect(DEFAULT_BRAIN_DOCK_PREFERENCES).toMatchObject({ side: 'right', size: 'slim', open: false });
    expect(readBrainDockPreferences()).toEqual(DEFAULT_BRAIN_DOCK_PREFERENCES);
  });

  it('regression: keeps a saved LEFT choice — only a missing side falls to the default', () => {
    window.localStorage.setItem(BRAIN_DOCK_STORAGE_KEY, JSON.stringify({ ...DEFAULT_BRAIN_DOCK_PREFERENCES, side: 'left', open: true }));
    expect(readBrainDockPreferences()).toMatchObject({ side: 'left', open: true });
    expect(sanitizeBrainDockPreferences({ mode: 'docked' })).toMatchObject({ side: 'right', open: false });
    expect(sanitizeBrainDockPreferences({ side: 'sideways' }).side).toBe('right');
    expect(sanitizeBrainDockPreferences(null).side).toBe('right');
  });

  it('keeps a saved RIGHT choice', () => {
    expect(sanitizeBrainDockPreferences({ side: 'right' }).side).toBe('right');
  });
});
