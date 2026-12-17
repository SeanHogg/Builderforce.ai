import { describe, it, expect } from 'vitest';
import { buildTranscript } from './transcript';
import { errorSections, headSections, jsonSections } from './transcriptSections';
import {
  buildChatDiagnosticsReport,
  PASTE_SAFE_REPORT_CHARS,
  type BrainMessage,
  type BrainTraceEvent,
  type ChatDiagnosticsData,
} from '@seanhogg/builderforce-brain-embedded';

/**
 * The transcript is rendered by the one `diagnosticsReport` builder from section providers.
 * These pin what moving it there must not change: the order of its sections, and the JSON
 * appendix staying LAST and inside the paste budget.
 */

const CHAT: ChatDiagnosticsData = { surface: 'VS Code (VSIX)', chatId: 113, mode: 'work', projectId: 7 };
const MESSAGES: BrainMessage[] = [
  { role: 'user', content: 'plan the migration' } as BrainMessage,
  { role: 'assistant', content: 'Filed twelve tickets.' } as BrainMessage,
];
const TRACE: BrainTraceEvent[] = [
  { ts: '2026-09-15T10:00:00.000Z', category: 'tool', label: 'builtin_tasks_create', args: { title: 'x' }, result: { ok: true } },
];

function input(extra: Record<string, unknown> = {}) {
  return {
    messages: MESSAGES,
    trace: TRACE,
    assistantName: 'BuilderForce',
    chatTitle: 'Migration',
    chatId: 113,
    diagnostics: CHAT,
    error: 'boom',
    report: buildChatDiagnosticsReport({
      diagnostics: CHAT,
      events: TRACE,
      messages: MESSAGES,
      surface: 'VS Code (VSIX)',
      now: () => new Date('2026-09-15T12:00:00.000Z'),
    }),
    ...extra,
  };
}

describe('transcript section providers', () => {
  it('head sections come in report order: identity, chat diagnostics, provenance, run diagnostics', () => {
    const ids = headSections(input(), TRACE).map((s) => s.id);
    expect(ids.slice(0, 3)).toEqual(['identity', 'chat-diagnostics', 'provenance']);
    expect(ids).toContain('diagnostics');
    expect(ids.indexOf('diagnostics')).toBeGreaterThan(ids.indexOf('provenance'));
  });

  it('error and json sections are absent when there is nothing to say', () => {
    expect(errorSections(input({ error: null }))).toEqual([]);
    expect(jsonSections(input({ report: undefined }))).toEqual([]);
    expect(errorSections(input()).map((s) => s.id)).toEqual(['conversation-error']);
    expect(jsonSections(input()).map((s) => s.id)).toEqual(['acceptance', 'json']);
  });
});

describe('buildTranscript', () => {
  it('regression: the transcript keeps its sections in the same order, JSON appendix last', () => {
    const text = buildTranscript(input());
    const at = [
      '# BuilderForce chat transcript',
      '## Chat diagnostics',
      '## You',
      '### Conversation error',
      '## Diagnostics (JSON)',
    ].map((h) => text.indexOf(h));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('regression: the JSON appendix stays inside the paste budget on a huge conversation', () => {
    const messages = Array.from({ length: 80 }, (_, i) =>
      ({ role: i % 2 ? 'assistant' : 'user', content: `turn ${i} ${'x'.repeat(2_500)}` }) as BrainMessage);
    const text = buildTranscript(input({ messages }));
    expect(text.length).toBeLessThanOrEqual(PASTE_SAFE_REPORT_CHARS + 1);
    const start = text.indexOf('## Diagnostics (JSON)');
    expect(start).toBeGreaterThan(-1);
    const fence = text.indexOf('```json', start);
    const end = text.indexOf('```', fence + 7);
    expect(() => JSON.parse(text.slice(fence + 7, end).trim())).not.toThrow();
  });
});
