import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { executionStatusEnum } from './kernel';

const migrations = resolve(__dirname, '..', '..', '..', '..', 'migrations');

/** Values the type was created with before migrations tracked it (bootstrap); every later value needs ADD VALUE. */
const BASELINE = ['pending', 'submitted', 'running', 'completed', 'failed', 'cancelled'];

const sql = readdirSync(migrations)
  .filter((f) => f.endsWith('.sql'))
  .map((f) => readFileSync(resolve(migrations, f), 'utf8').replace(/--[^\n]*/g, ''))
  .join('\n');

describe('execution_status enum vs migrations', () => {
  it('regression: every execution_status enum value is created by a migration', () => {
    const missing = executionStatusEnum.enumValues.filter((value) => {
      if (BASELINE.includes(value)) return false;
      const addValue = new RegExp(
        `ALTER\\s+TYPE\\s+execution_status\\s+ADD\\s+VALUE\\s+(IF\\s+NOT\\s+EXISTS\\s+)?'${value}'`,
        'i',
      );
      return !addValue.test(sql);
    });
    expect(missing).toEqual([]);
  });
});
