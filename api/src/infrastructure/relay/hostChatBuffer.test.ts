import { describe, expect, it } from 'vitest';
import { HostChatBuffer, logFrame } from './hostChatBuffer';

describe('HostChatBuffer', () => {
  it('numbers messages and keeps only the last 100', () => {
    const buf = new HostChatBuffer();
    for (let i = 0; i < 105; i++) buf.append({ role: 'user', content: `m${i}` });
    expect(buf.history).toHaveLength(100);
    expect(buf.history[0]).toMatchObject({ content: 'm5', seq: 6 });
  });

  it('keeps only the last 200 log lines', () => {
    const buf = new HostChatBuffer();
    for (let i = 0; i < 205; i++) buf.appendLog('info', `l${i}`);
    expect(buf.logLines).toHaveLength(200);
    expect(buf.logLines[0]?.message).toBe('l5');
  });

  it('regression: a new session clears the history and restarts the sequence', () => {
    const buf = new HostChatBuffer();
    buf.append({ role: 'user', content: 'a' });
    buf.resetSession();
    expect(buf.history).toHaveLength(0);
    expect(buf.append({ role: 'user', content: 'b' }).seq).toBe(1);
  });

  it('logFrame carries executionId only when the line has one', () => {
    expect(logFrame({ ts: 't', level: 'info', message: 'm' })).not.toHaveProperty('executionId');
    expect(logFrame({ ts: 't', level: 'info', message: 'm', executionId: 7 })).toMatchObject({ type: 'log', executionId: 7 });
  });
});
