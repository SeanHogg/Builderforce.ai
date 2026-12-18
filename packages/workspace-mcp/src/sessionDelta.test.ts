import { describe, expect, it } from 'vitest';
import {
  SESSION_DELTA_DESCRIPTION, SESSION_DELTA_MAX_BASE, SESSION_DELTA_MAX_PATHS, SESSION_DELTA_SCHEMA, validateSessionDeltaArgs,
} from './sessionDelta.js';

describe('session_delta contract', () => {
  it('has a description and an object schema whose limits match the validator', () => {
    expect(SESSION_DELTA_DESCRIPTION.length).toBeGreaterThan(0);
    expect(SESSION_DELTA_SCHEMA.type).toBe('object');
    expect(SESSION_DELTA_SCHEMA.properties.base.maxLength).toBe(SESSION_DELTA_MAX_BASE);
    expect(SESSION_DELTA_SCHEMA.properties.paths.maxItems).toBe(SESSION_DELTA_MAX_PATHS);
    expect(Object.keys(SESSION_DELTA_SCHEMA.properties).sort()).toEqual(['analyzers', 'base', 'paths']);
  });
});

describe('validateSessionDeltaArgs', () => {
  it('accepts no arguments and returns an empty object', () => {
    expect(validateSessionDeltaArgs({})).toEqual({});
  });

  it('keeps only the known, validated fields', () => {
    expect(validateSessionDeltaArgs({ base: 'main', paths: ['a.ts', 'b/c.ts'], analyzers: false, extra: 1 })).toEqual({
      base: 'main', paths: ['a.ts', 'b/c.ts'], analyzers: false,
    });
  });

  it('accepts an empty paths array and analyzers:true', () => {
    expect(validateSessionDeltaArgs({ paths: [], analyzers: true })).toEqual({ paths: [], analyzers: true });
  });

  it('accepts a base at exactly the max length', () => {
    const base = 'a'.repeat(SESSION_DELTA_MAX_BASE);
    expect(validateSessionDeltaArgs({ base })).toEqual({ base });
  });

  it.each([
    ['empty', ''],
    ['too long', 'a'.repeat(SESSION_DELTA_MAX_BASE + 1)],
    ['a flag (option injection into git)', '--output=/tmp/x'],
    ['a single dash', '-p'],
    ['a number', 5],
    ['null', null],
  ])('rejects a base that is %s', (_label, base) => {
    expect(() => validateSessionDeltaArgs({ base })).toThrow(/base must be a git ref/);
  });

  it.each([
    ['not an array', 'a.ts'],
    ['holding an empty string', ['a', '']],
    ['holding a non-string', ['a', 1]],
    ['over the max', Array.from({ length: SESSION_DELTA_MAX_PATHS + 1 }, () => 'a')],
  ])('rejects paths that are %s', (_label, paths) => {
    expect(() => validateSessionDeltaArgs({ paths })).toThrow(/paths must contain up to/);
  });

  it('accepts paths at exactly the max', () => {
    const paths = Array.from({ length: SESSION_DELTA_MAX_PATHS }, () => 'a');
    expect(validateSessionDeltaArgs({ paths }).paths).toHaveLength(SESSION_DELTA_MAX_PATHS);
  });

  it.each(['true', 1, null])('rejects analyzers that is %s', (analyzers) => {
    expect(() => validateSessionDeltaArgs({ analyzers })).toThrow('analyzers must be a boolean');
  });
});
