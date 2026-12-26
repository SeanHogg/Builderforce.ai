import { expect, it } from 'vitest';
import { DEFAULT_MODEL_CHOICE_LABELS, buildModelItems } from './modelChoice';

it('regression: a workspace model no engine can serve is listed with its reason and cannot be picked; its neighbour is as before', () => {
  const items = buildModelItems(
    {
      byo: [], free: [], plan: [], paid: [],
      configured: [
        { id: 'tenant_model:old', label: 'Old bot', unavailable: 'cannot run' },
        { id: 'tenant_model:bot', label: 'Bot' },
      ],
    },
    DEFAULT_MODEL_CHOICE_LABELS, undefined, { signedIn: true },
  ).filter((item) => item.category === 'configured');
  expect(items[0]).toMatchObject({ label: 'Old bot', detail: 'cannot run', unavailable: true });
  expect(items[1]).toMatchObject({ label: 'Bot', detail: 'tenant_model:bot' });
  expect(items[1]).not.toHaveProperty('unavailable');
});
