import { expect, it } from 'vitest';
import { servicesPhase } from './runPhase';

it.each([
  ['a run with no services', [], 'live'],
  ['one still starting', ['starting'], 'starting'],
  ['one up while another starts', ['live', 'starting'], 'live'],
  ['one failed while another is up', ['live', 'failed'], 'failed'],
] as const)('regression: %s', (_case, states, phase) => {
  expect(servicesPhase(states.map((state) => ({ state })))).toBe(phase);
});
