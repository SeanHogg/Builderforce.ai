import { describe, expect, it } from 'vitest';
import { buildModelItems, DEFAULT_MODEL_CHOICE_LABELS as L, type ChatModelOptions } from './modelChoice';
import { groupModelItems } from './modelGroups';
import { BUILDERFORCE_PRODUCT_NAME } from './modelIdentity';

const options: ChatModelOptions = {
  local: [
    { id: 'local/ollama/qwen3:8b', label: 'Qwen 3 8B', runtime: 'Ollama' },
    { id: 'local/kimi-code/k3', label: 'Kimi K3', runtime: 'Kimi Code' },
    { id: 'local/key-openai/gpt-5', label: 'gpt-5', runtime: 'OpenAI (your key)' },
  ],
  byo: [],
  free: ['free/qwen'],
  plan: [],
  paid: [],
};

describe('buildModelItems for a signed-out viewer', () => {
  it('regression: builds no Builderforce routed row — no Auto, no "Builderforce Free" / "PRO"', () => {
    const items = buildModelItems(options, L, { product: 'pro', canChoose: true }, { signedIn: false });
    expect(items.every(item => item.key.startsWith('model:local/'))).toBe(true);
    expect(items.some((item) => item.key === 'auto' || item.category === 'auto')).toBe(false);
    expect(items.some((item) => item.label === BUILDERFORCE_PRODUCT_NAME.free || item.label === BUILDERFORCE_PRODUCT_NAME.pro)).toBe(false);
  });

  it('keeps every row this machine runs or calls itself: on-device, the Kimi login and a stored API key', () => {
    const items = buildModelItems(options, L, undefined, { signedIn: false });
    const keys = items.map((item) => item.key);
    expect(keys).toEqual(expect.arrayContaining(['model:local/ollama/qwen3:8b', 'model:local/kimi-code/k3', 'model:local/key-openai/gpt-5']));
    // The key row is the person's own login (it leaves the device), grouped with Kimi, not under "On this device".
    const groups = groupModelItems(items, 'signedOut');
    expect(groups.map((group) => group.group)).toEqual(['device', 'logins']);
    expect(groups[1]!.items.map((item) => item.key)).toEqual(['model:local/kimi-code/k3', 'model:local/key-openai/gpt-5']);
  });

  it('is empty when nothing local and no account exist (the picker shows its empty state)', () => {
    expect(buildModelItems({ byo: [], free: [], plan: [], paid: [] }, L, undefined, { signedIn: false })).toEqual([]);
  });

  it('regression: signed in (or unstated), the routed row still leads the list', () => {
    expect(buildModelItems(options, L)[0]).toMatchObject({ key: 'auto' });
    expect(buildModelItems(options, L, undefined, { signedIn: true })[0]).toMatchObject({ key: 'auto' });
  });
});
