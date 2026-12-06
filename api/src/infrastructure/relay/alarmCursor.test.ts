import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createAlarmCursor, type AlarmStorage } from './alarmCursor';

function fakeStorage() {
  const data = new Map<string, unknown>();
  const log: string[] = [];
  let alarm: number | null = null;
  const storage: AlarmStorage = {
    get: async <T,>(key: string) => data.get(key) as T | undefined,
    put: async (key: string, value: unknown) => { log.push(`put:${key}`); data.set(key, value); },
    delete: async (key: string) => { log.push(`delete:${key}`); return data.delete(key); },
    setAlarm: async (at: number) => { log.push('setAlarm'); alarm = at; },
    deleteAlarm: async () => { log.push('deleteAlarm'); alarm = null; },
  };
  return { storage, log, data, alarm: () => alarm };
}

describe('createAlarmCursor — the shared alarm/cursor state machine', () => {
  it('loads null when there is no cursor, and the cursor once saved', async () => {
    const s = fakeStorage();
    const cursors = createAlarmCursor<{ stage: string }>(() => s.storage);
    expect(await cursors.load()).toBeNull();
    await cursors.save({ stage: 'prep' });
    expect(await cursors.load()).toEqual({ stage: 'prep' });
    expect(s.alarm()).toBeNull();
  });

  it('arms now, or after a delay', async () => {
    const s = fakeStorage();
    const cursors = createAlarmCursor<number>(() => s.storage, 'cursor', () => 1_000);
    await cursors.arm();
    expect(s.alarm()).toBe(1_000);
    await cursors.arm(2_000);
    expect(s.alarm()).toBe(3_000);
  });

  it('regression: saveAndArm stores the cursor BEFORE it sets the alarm', async () => {
    const s = fakeStorage();
    const cursors = createAlarmCursor<number>(() => s.storage, 'cursor', () => 5);
    await cursors.saveAndArm(7, 10);
    expect(s.log).toEqual(['put:cursor', 'setAlarm']);
    expect(s.alarm()).toBe(15);
    expect(await cursors.load()).toBe(7);
  });

  it('clear drops the cursor then cancels the alarm; drop and disarm are each one half', async () => {
    const s = fakeStorage();
    const cursors = createAlarmCursor<number>(() => s.storage);
    await cursors.saveAndArm(1);
    await cursors.clear();
    expect(s.log.slice(-2)).toEqual(['delete:cursor', 'deleteAlarm']);
    expect(await cursors.load()).toBeNull();
    expect(s.alarm()).toBeNull();
    await cursors.saveAndArm(2);
    await cursors.drop();
    expect(s.alarm()).not.toBeNull();
    await cursors.disarm();
    expect(s.alarm()).toBeNull();
  });

  it('reads storage lazily, so a DO can pass it before its own state exists', async () => {
    let s = fakeStorage();
    const cursors = createAlarmCursor<number>(() => s.storage);
    s = fakeStorage();
    await cursors.save(3);
    expect(s.data.get('cursor')).toBe(3);
  });
});

describe('regression: both alarm-driven DOs run on the one helper (D6)', () => {
  const read = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url).href), 'utf8');
  for (const file of ['./AnalysisRunnerDO.ts', './CloudRunnerDO.ts']) {
    it(`${file} owns no cursor key and calls no setAlarm itself`, () => {
      const source = read(file);
      expect(source).toMatch(/createAlarmCursor</);
      expect(source).not.toMatch(/CURSOR_KEY/);
      expect(source).not.toMatch(/setAlarm\(/);
      expect(source).not.toMatch(/persistAndArm/);
    });
  }
});
