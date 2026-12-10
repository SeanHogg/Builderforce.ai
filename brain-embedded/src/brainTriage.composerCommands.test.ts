import { describe, expect, it } from 'vitest';
import { buildBrainTriageReport } from './brainTriage';
import { composerCommandExchanges, composerCommandMetadata } from './composerCommandRows';
import { replyRowOf } from './composerCommands/replyRow';
import type { ComposerReply } from './composerCommands/reply';
import type { BrainMessage } from './types';

let seq = 0;
const row = (role: string, content: string, metadata: string | null, createdAt: string): BrainMessage => ({
  id: ++seq, seq, role, content, metadata, createdAt,
});
const input = (jobId: string, line: string, at: string) =>
  row('user', line, composerCommandMetadata({ kind: 'input', jobId }), at);
const reply = (jobId: string, answer: ComposerReply, at: string) => {
  const stored = replyRowOf(jobId, answer);
  return row('assistant', stored.content, stored.metadata, at);
};

/** `/starter-kit` answered, then `/launch` refused as unavailable — the rows a surface persists, never model turns. */
const conversation: BrainMessage[] = [
  row('user', 'hello', null, '2026-12-09T10:00:00Z'),
  input('kit', '/starter-kit growth-workforce', '2026-12-09T10:01:00Z'),
  reply('kit', { kind: 'text', tone: 'info', lines: ['Starter kit applied: 4 files written', 'Services: crm', 'Resources: 2'] }, '2026-12-09T10:01:02Z'),
  input('launch', '/launch', '2026-12-09T10:02:00Z'),
  reply('launch', { kind: 'text', tone: 'error', refusal: 'unavailable', lines: ['/launch cannot run here: Available in the desktop app for now'] }, '2026-12-09T10:02:01Z'),
  input('late', '/help starter-kit', '2026-12-09T10:03:00Z'),
];

describe('copied triage report — composer commands', () => {
  it('lists every command the person ran, in order, with its outcome and reply (a refusal with its reason)', () => {
    const report = buildBrainTriageReport({ capturedAt: '2026-12-09T10:04:00Z', events: [], messages: conversation });
    const section = report.slice(report.indexOf('--- Composer commands (3) ---'), report.indexOf('--- Conversation'));
    expect(section).toContain('[2026-12-09T10:01:00Z] /starter-kit growth-workforce → ok\n    Starter kit applied: 4 files written\n    Services: crm\n    Resources: 2');
    expect(section).toContain('[2026-12-09T10:02:00Z] /launch → unavailable (refused, never ran)\n    /launch cannot run here: Available in the desktop app for now');
    expect(section).toContain('[2026-12-09T10:03:00Z] /help starter-kit → no reply recorded (still running, or interrupted)');
    expect(section.indexOf('/starter-kit')).toBeLessThan(section.indexOf('/launch →'));
    expect(section.indexOf('/launch →')).toBeLessThan(section.indexOf('/help starter-kit'));
  });

  it('tells a command that failed from one that was refused, and omits the section when no command ran', () => {
    const failed = [input('x', '/starter-kit', 't1'), reply('x', { kind: 'text', tone: 'error', lines: ['/starter-kit failed: boom'] }, 't2')];
    expect(composerCommandExchanges(failed)).toEqual([{ at: 't1', line: '/starter-kit', jobId: 'x', outcome: 'error', reply: ['/starter-kit failed: boom'] }]);
    const plain = buildBrainTriageReport({ capturedAt: 'now', events: [], messages: [conversation[0]] });
    expect(plain).not.toContain('--- Composer commands');
  });
});
