import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMPOSER_COMMAND_META_KEY, isComposerCommandMetadata, withoutComposerCommandRows } from './composerCommandRows';

describe('composerCommandRows', () => {
  it('regression: the pinned key equals brain-embedded COMPOSER_COMMAND_META_KEY', () => {
    const source = readFileSync(resolve(__dirname, '../../../../packages/brain-embedded/src/composerCommandRows.ts'), 'utf8');
    const match = /export const COMPOSER_COMMAND_META_KEY = '([^']+)'/.exec(source);
    expect(match?.[1]).toBe(COMPOSER_COMMAND_META_KEY);
  });

  it('regression: the REAL flat Brain-chat mark (composerCommandMetadata) is recognised, as is the nested canvas one', () => {
    expect(isComposerCommandMetadata(JSON.stringify({ composerCommand: 'input', jobId: 'j1' }))).toBe(true);
    expect(isComposerCommandMetadata(JSON.stringify({ composerCommand: 'reply', jobId: 'j1', reply: { kind: 'text' } }))).toBe(true);
    expect(isComposerCommandMetadata({ composerCommand: { kind: 'input', jobId: 'j1' } })).toBe(true);
  });

  it('regression: a null, unknown-kind or malformed mark is an ordinary row (as the client parser treats it)', () => {
    expect(isComposerCommandMetadata(JSON.stringify({ composerCommand: null }))).toBe(false);
    expect(isComposerCommandMetadata(JSON.stringify({ composerCommand: 'evil' }))).toBe(false);
    expect(isComposerCommandMetadata(JSON.stringify({ composerCommand: { kind: 'evil' } }))).toBe(false);
    expect(isComposerCommandMetadata(JSON.stringify({ composerCommand: {} }))).toBe(false);
    expect(isComposerCommandMetadata(JSON.stringify({ composerCommand: ['input'] }))).toBe(false);
  });

  it('regression: withoutComposerCommandRows drops only the command rows', () => {
    const rows = [
      { id: 1, metadata: JSON.stringify({ composerCommand: 'input' }) },
      { id: 2, metadata: JSON.stringify({ composerCommand: 'reply' }) },
      { id: 3, metadata: null },
      { id: 4, metadata: JSON.stringify({ authoredBy: {} }) },
    ];
    expect(withoutComposerCommandRows(rows).map((row) => row.id)).toEqual([3, 4]);
  });

  it('regression: a command row (JSON string or object metadata) is recognised; other rows are not', () => {
    expect(isComposerCommandMetadata(JSON.stringify({ composerCommand: { kind: 'input' } }))).toBe(true);
    expect(isComposerCommandMetadata({ composerCommand: { kind: 'reply' } })).toBe(true);
    expect(isComposerCommandMetadata(JSON.stringify({ addressedTo: { kind: 'human' } }))).toBe(false);
    expect(isComposerCommandMetadata('not json')).toBe(false);
    expect(isComposerCommandMetadata(null)).toBe(false);
    expect(isComposerCommandMetadata(undefined)).toBe(false);
  });
});
