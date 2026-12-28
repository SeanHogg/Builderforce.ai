import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { DEFAULT_TIMELINE_LABELS } from './labels';
import { ErrorRow } from './StepRows';
import { groupToolNodes } from './toolGroups';

const failure = { key: 'a', kind: 'error' as const, ts: 1, order: 0, label: 'llm.complete', message: 'Error: upstream request X failed' };
const settled = { ...failure, key: 'b', ts: 2, label: 'canvas.turn', message: 'upstream request X failed' };

it('regression: a provider failure is readable without exposing technical details until expanded', () => {
  const el = document.createElement('ul');
  const root = createRoot(el);
  act(() => root.render(<ErrorRow node={failure} labels={{ ...DEFAULT_TIMELINE_LABELS, chatError: {
    providerUnavailable: 'Try again later', providerDetails: 'More information',
  } }} />));
  expect(el.textContent).toContain('Try again later');
  const details = el.querySelector('details')!;
  expect(details.open).toBe(false);
  expect(el.textContent).not.toContain(failure.message);
  expect(details.querySelector('summary')?.textContent).toBe('More information');
  act(() => {
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
  });
  expect(details.querySelector('code')?.textContent).toBe(failure.message);
  act(() => root.unmount());
});

it('regression: collapse only the matching settlement and preserve the original diagnostic events', () => {
  const trace = [failure, settled];
  expect(groupToolNodes(trace)).toEqual([failure]);
  expect(trace).toHaveLength(2);
  expect(groupToolNodes([failure, { ...settled, message: 'Saving failed' }])).toHaveLength(2);
  expect(groupToolNodes([failure, { ...settled, label: 'llm.complete' }])).toHaveLength(2);
});
