import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMPOSER_COMMAND_META_KEY, isComposerCommandMetadata } from './composerCommandRows';

describe('composerCommandRows', () => {
  it('regression: the pinned key equals brain-embedded COMPOSER_COMMAND_META_KEY', () => {
    const source = readFileSync(resolve(__dirname, '../../../../brain-embedded/src/composerCommandRows.ts'), 'utf8');
    const match = /export const COMPOSER_COMMAND_META_KEY = '([^']+)'/.exec(source);
    expect(match?.[1]).toBe(COMPOSER_COMMAND_META_KEY);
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
