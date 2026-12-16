import { describe, expect, it } from 'vitest';
import { createHeldWriter, createRunLog } from './runLog';

const t = (key: string, values?: Record<string, string | number>) => (values ? `${key} ${JSON.stringify(values)}` : key);

describe('createHeldWriter', () => {
  it('forwards straight to an attached terminal', () => {
    const writer = createHeldWriter();
    const seen: string[] = [];
    writer.attach((data) => seen.push(data));
    writer.write('a');
    writer.write('b');
    expect(seen).toEqual(['a', 'b']);
  });

  it('keeps only the tail when more is held than the limit', () => {
    const writer = createHeldWriter(4);
    for (const chunk of ['aa', 'bb', 'cc']) writer.write(chunk);
    const seen: string[] = [];
    writer.attach((data) => seen.push(data));
    expect(seen.join('')).toBe('bbcc');
  });

  it('a remounted terminal takes over; the old one hears nothing more', () => {
    const writer = createHeldWriter();
    const first: string[] = [];
    const second: string[] = [];
    writer.attach((data) => first.push(data));
    writer.write('one');
    writer.attach((data) => second.push(data));
    writer.write('two');
    expect(first).toEqual(['one']);
    expect(second).toEqual(['two']);
  });

  it('regression: what the auto-started run narrates before the xterm mounts reaches the terminal when it does', () => {
    // The run starts by itself and its log was bound to "no terminal yet", so its lines were dropped and
    // "Show terminal" opened an empty pane beside a preview saying the terminal shows why it stopped.
    const writer = createHeldWriter();
    const log = createRunLog(writer.write, t);
    log.banner('runStarted');
    log.error('serviceFailed', { service: 'web', message: 'Cannot find module vite' });
    const seen: string[] = [];
    writer.attach((data) => seen.push(data));
    const text = seen.join('');
    expect(text).toContain('runStarted');
    expect(text).toContain('serviceFailed {"service":"web","message":"Cannot find module vite"}');
  });
});

describe('createHeldWriter detach', () => {
  it('regression: a terminal that unmounts is detached — output is held for the next one, never written to the disposed one', () => {
    const writer = createHeldWriter();
    const first: string[] = [];
    const detach = writer.attach((data) => first.push(data));
    writer.write('a');
    detach();
    writer.write('b');
    expect(first).toEqual(['a']);
    const second: string[] = [];
    writer.attach((data) => second.push(data));
    expect(second).toEqual(['b']);
  });

  it('regression: a stale detach (an older terminal unmounting after a newer one attached) leaves the newer one attached', () => {
    const writer = createHeldWriter();
    const detachOld = writer.attach(() => undefined);
    const fresh: string[] = [];
    writer.attach((data) => fresh.push(data));
    detachOld();
    writer.write('c');
    expect(fresh).toEqual(['c']);
  });
});
