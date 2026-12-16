import { getRunDriver } from '../runDriver';
import type { RunKey } from './runTypes';

/**
 * The run driver owns CHAT runs only (numeric keys): a run hosted through
 * `startEngineRun` (a string key) always executes in this process.
 */
export function driverFor(key: RunKey) {
  return typeof key === 'number' ? getRunDriver() : null;
}
