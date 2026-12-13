import { describe, expect, it } from 'vitest';
import { buildModelItems, DEFAULT_MODEL_CHOICE_LABELS, type ChatModelOptions } from './modelChoice';
import { byoIdsOfModelOptions, byoModelIds, groupModelItems, modelGroupOf, tierModelItems } from './modelGroups';

const OPTIONS: ChatModelOptions = {
  local: [
    { id: 'local/ollama/qwen3:8b', label: 'Qwen 3 8B', runtime: 'Ollama' },
    { id: 'local/kimi-code/kimi-for-coding', label: 'Kimi for Coding', runtime: 'Kimi Code' },
  ],
  byo: [{ id: 'claude-sonnet-5-5', vendor: 'anthropic' }],
  free: ['llama-free'],
  plan: ['plan-model'],
  paid: ['premium-model'],
  configured: [{ id: 'tenant_model:house', label: 'House model' }],
};
const items = buildModelItems(OPTIONS, DEFAULT_MODEL_CHOICE_LABELS, { product: 'pro', canChoose: true });
const keys = (rows: readonly { key: string }[]) => rows.map((row) => row.key);

describe('modelGroupOf', () => {
  it('files every row under who it belongs to, a hosted login apart from a connected account', () => {
    const group = (key: string) => modelGroupOf(items.find((item) => item.key === key)!);
    expect(group('auto')).toBe('builderforce');
    expect(group('model:llama-free')).toBe('builderforce');
    expect(group('model:premium-model')).toBe('builderforce');
    expect(group('model:local/ollama/qwen3:8b')).toBe('device');
    expect(group('model:local/kimi-code/kimi-for-coding')).toBe('logins');
    expect(group('byo_pool')).toBe('accounts');
    expect(group('model:claude-sonnet-5-5')).toBe('accounts');
    expect(group('model:tenant_model:house')).toBe('workspace');
  });
});

describe('byoModelIds', () => {
  it('holds the connected-account models only, never a local login', () => {
    expect([...byoModelIds(items)]).toEqual(['claude-sonnet-5-5']);
  });
});

describe('byoIdsOfModelOptions', () => {
  it('regression: the ONE derivation from the model options equals the set the Agents tab plans with, labels or none', () => {
    expect([...byoIdsOfModelOptions(OPTIONS)]).toEqual([...byoModelIds(items)]);
    expect([...byoIdsOfModelOptions(OPTIONS, DEFAULT_MODEL_CHOICE_LABELS, { product: 'pro', canChoose: true })]).toEqual(['claude-sonnet-5-5']);
    // A host that only knows its connected accounts (the editor) gets the same ids, never a local login's.
    expect([...byoIdsOfModelOptions({ byo: OPTIONS.byo, free: [], plan: [], paid: [], local: OPTIONS.local })]).toEqual(['claude-sonnet-5-5']);
  });
});

describe('groupModelItems', () => {
  it('paid: every group, the pool catalogue pinnable, in display order', () => {
    const sections = groupModelItems(items, 'paid');
    expect(sections.map((s) => s.group)).toEqual(['builderforce', 'device', 'logins', 'accounts', 'workspace']);
    expect(keys(sections[0]!.items)).toEqual(['auto', 'model:llama-free', 'model:plan-model', 'model:premium-model']);
    expect(sections.some((s) => s.poolPinsLocked)).toBe(false);
  });

  it('free: the pool row alone with the pin row locked, plus devices, logins and connected accounts', () => {
    const sections = groupModelItems(items, 'free');
    expect(keys(sections[0]!.items)).toEqual(['auto']);
    expect(sections[0]!.poolPinsLocked).toBe(true);
    expect(sections.map((s) => s.group)).toEqual(['builderforce', 'device', 'logins', 'accounts', 'workspace']);
    expect(keys(tierModelItems(items, 'free'))).not.toContain('model:premium-model');
  });

  it('regression: signed out has no Builderforce pool and no account rows, but keeps this device and own logins (Kimi)', () => {
    const sections = groupModelItems(items, 'signedOut');
    expect(sections.map((s) => s.group)).toEqual(['device', 'logins']);
    expect(keys(sections.flatMap((s) => s.items))).toEqual(['model:local/ollama/qwen3:8b', 'model:local/kimi-code/kimi-for-coding']);
  });

  it('leaves a group out when it has no rows', () => {
    const only = buildModelItems({ byo: [], free: [], plan: [], paid: [] }, DEFAULT_MODEL_CHOICE_LABELS);
    expect(groupModelItems(only, 'paid').map((s) => s.group)).toEqual(['builderforce']);
    expect(groupModelItems(only, 'free')[0]!.poolPinsLocked).toBe(false);
  });
});
