import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LlmUsageStats } from '@/lib/adminApi';
import { modelSearchText, usageModelDescriptor, usageModelTotals, type ModelRow } from './usageModelDescriptor';

const t = ((key: string) => key) as never;
const fmt = (n: number) => `#${n}`;
const descriptor = usageModelDescriptor(t, fmt);
const text = (node: React.ReactNode) => renderToStaticMarkup(<>{node}</>).replace(/<[^>]*>/g, '');
const row = (over: Partial<ModelRow> = {}): ModelRow => ({
  vendor: 'openrouter', model: 'm', requests: 10, retries: 1, streamed_requests: 2, prompt_tokens: 3, completion_tokens: 4, total_tokens: 7, ...over,
} as ModelRow);

describe('usageModelDescriptor', () => {
  it('regression: by-model table keeps its columns after moving onto LocalCollection', () => {
    expect(descriptor.columns.map((c) => c.header)).toEqual([
      'usage.vendor', 'usage.model', 'usage.requests', 'usage.retries', 'usage.streamed',
      'usage.promptTokens', 'usage.completionTokens', 'usage.totalTokens',
    ]);
    expect(descriptor.columns.map((c) => c.key)).toEqual([
      'vendor', 'model', 'requests', 'retries', 'streamed', 'promptTokens', 'completionTokens', 'totalTokens',
    ]);
    // Old table right-aligned every numeric column.
    expect(descriptor.columns.filter((c) => c.align === 'end').map((c) => c.key)).toEqual([
      'requests', 'retries', 'streamed', 'promptTokens', 'completionTokens', 'totalTokens',
    ]);
  });

  it('is a read-only collection with a default sort and empty-state key', () => {
    expect(descriptor.entity).toBeNull();
    expect(descriptor.defaultSort).toEqual({ key: 'vendor', dir: 'asc' });
    expect(descriptor.emptyKey).toBe('empty');
  });

  it('regression: cells render the same values the old <td>s did', () => {
    const r = row();
    expect(descriptor.columns.map((c) => text(c.cell(r)))).toEqual(['openrouter', 'm', '#10', '#1', '#2', '#3', '#4', '#7']);
  });

  it('search matches model and vendor', () => {
    expect(modelSearchText(row({ model: 'gpt-x', vendor: 'openrouter' }))).toBe('gpt-x openrouter');
  });

  it('orders vendor A-Z, then requests descending', () => {
    const vendor = descriptor.columns[0].compare!;
    const rows = [row({ vendor: 'nvidia', model: 'a', requests: 5 }), row({ vendor: 'cerebras', model: 'c', requests: 20 }), row({ vendor: 'cerebras', model: 'b', requests: 50 })];
    expect(rows.sort(vendor).map((r) => r.model)).toEqual(['b', 'c', 'a']);
  });

  it('regression: the Total line sums the same totals the old footer did', () => {
    const usage = {
      totals: { requests: 100, promptTokens: 30, completionTokens: 40, totalTokens: 70, modelCount: 2 },
      byModel: [row({ retries: 1, streamed_requests: 2 }), row({ model: 'n', retries: 4, streamed_requests: 5 })],
      daily: [],
      failovers: [],
    } as unknown as LlmUsageStats;
    expect(usageModelTotals(t, usage)).toEqual([
      ['usage.requests', 100],
      ['usage.retries', 5],
      ['usage.streamed', 7],
      ['usage.promptTokens', 30],
      ['usage.completionTokens', 40],
      ['usage.totalTokens', 70],
    ]);
  });
});
