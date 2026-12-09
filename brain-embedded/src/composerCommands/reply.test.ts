import { describe, expect, it } from 'vitest';
import { createComposerCommandRegistry } from './registry';
import { isComposerReply, replyFromContent, storedComposerReply } from './reply';

const help = createComposerCommandRegistry([], { describe: () => 'd' }).help();

describe('isComposerReply', () => {
  it('accepts a well formed text reply and a help reply with its model', () => {
    expect(isComposerReply({ kind: 'text', tone: 'info', lines: ['a'], link: 'https://x.test', actions: [{ label: 'Go', command: '/launch' }] })).toBe(true);
    expect(isComposerReply({ kind: 'help', help, lines: ['x'] })).toBe(true);
  });

  it('regression: malformed stored replies are rejected, never trusted', () => {
    for (const bad of [
      null, 'x', 1, [], {}, { kind: 'text' }, { kind: 'text', tone: 'loud', lines: [] }, { kind: 'text', tone: 'info', lines: [1] },
      { kind: 'text', tone: 'info', lines: [], link: 5 }, { kind: 'text', tone: 'info', lines: [], actions: 'x' },
      { kind: 'text', tone: 'info', lines: [], actions: [{ label: 1, command: '/x' }] },
      { kind: 'help' }, { kind: 'help', help: { entries: 'no' } }, { kind: 'help', help: { entries: [{}] } },
    ]) expect(isComposerReply(bad)).toBe(false);
  });
});

describe('isComposerReply help entries', () => {
  const entry = {
    id: 'x', syntax: '/x', description: 'd', example: '/x', insertText: '/x ', runnable: true,
    args: [{ name: 'a', required: true, choices: [{ value: 'v', label: 'V' }] }], flags: [{ name: 'f' }], availability: { ok: true },
  };
  const wrap = (patch: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ kind: 'help', help: { entries: [{ ...entry, ...patch }], ...extra } });

  it('accepts a complete entry and an unavailable one with a reason', () => {
    expect(isComposerReply(wrap({}))).toBe(true);
    expect(isComposerReply(wrap({ availability: { ok: false, reason: 'no' } }, { unknown: 'zz' }))).toBe(true);
  });

  it('regression: a help entry with a non-string example, bad availability, bad args/flags/choices or bad unknown is rejected', () => {
    for (const bad of [
      wrap({ example: {} }), wrap({ example: undefined }),
      wrap({ availability: { ok: 'yes' } }), wrap({ availability: { ok: false } }), wrap({ availability: { ok: false, reason: 5 } }),
      wrap({ args: [{}] }), wrap({ args: [null] }), wrap({ flags: [{ name: 5 }] }),
      wrap({ args: [{ name: 'a', choices: 'x' }] }), wrap({ args: [{ name: 'a', choices: [{ value: 1 }] }] }),
      wrap({ flags: [{ name: 'f', choices: [{ value: 'v', label: {} }] }] }), wrap({ args: [{ name: 'a', openHint: 3 }] }),
      wrap({}, { unknown: 5 }),
    ]) expect(isComposerReply(bad)).toBe(false);
  });
});

describe('storedComposerReply / replyFromContent', () => {
  it('regression: a help reply stored without its model is completed from the live registry help', () => {
    expect(storedComposerReply({ kind: 'help', lines: ['hi'] }, help)).toEqual({ kind: 'help', help, lines: ['hi'] });
    expect(storedComposerReply({ kind: 'help' }, undefined)).toBeNull();
  });

  it('regression: a malformed reply is null so the caller renders the row content instead', () => {
    expect(storedComposerReply({ kind: 'text', lines: 'x' }, help)).toBeNull();
    expect(replyFromContent('one\n\ntwo')).toEqual({ kind: 'text', tone: 'info', lines: ['one', 'two'] });
  });
});
