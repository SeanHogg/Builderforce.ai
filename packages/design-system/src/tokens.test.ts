// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { readTokenColors, sameTokenColors, STAGE_TOKENS, tokenVar, type TokenTable } from './tokens';

const TABLE = { ground: ['--own-ground', '--fallback-ground'], ink: ['--own-ink', '--fallback-ink'] } as const satisfies TokenTable;

function element(tokens: Record<string, string>, color = 'rgb(9, 9, 9)'): HTMLElement {
  const el = document.createElement('div');
  el.style.color = color;
  for (const [name, value] of Object.entries(tokens)) el.style.setProperty(name, value);
  document.body.append(el);
  return el;
}

afterEach(() => { document.body.innerHTML = ''; });

describe('tokenVar', () => {
  it('chains the own token, the fallback token and currentColor', () => {
    expect(tokenVar(['--a', '--b'])).toBe('var(--a, var(--b, currentColor))');
  });
});

describe('readTokenColors', () => {
  it('reads the own token, trimmed, in preference to its fallback', () => {
    const el = element({ '--own-ground': ' rgb(1, 2, 3) ', '--fallback-ground': 'rgb(4, 5, 6)' });
    expect(readTokenColors(el, TABLE).ground).toBe('rgb(1, 2, 3)');
  });

  it('falls back to the fallback token, then to the element text colour', () => {
    const el = element({ '--fallback-ground': 'rgb(4, 5, 6)' }, 'rgb(7, 8, 9)');
    expect(readTokenColors(el, TABLE)).toEqual({ ground: 'rgb(4, 5, 6)', ink: 'rgb(7, 8, 9)' });
  });

  it('regression: reports why colours were not normalised instead of swallowing the canvas failure', () => {
    const el = element({ '--own-ground': 'rgb(1, 2, 3)' });
    const create = document.createElement.bind(document);
    const warnings: unknown[][] = [];
    const warn = console.warn;
    console.warn = (...args: unknown[]) => { warnings.push(args); };
    document.createElement = ((tag: string) => {
      if (tag === 'canvas') throw new Error('no canvas here');
      return create(tag);
    }) as typeof document.createElement;
    try {
      expect(readTokenColors(el, TABLE).ground).toBe('rgb(1, 2, 3)');
    } finally {
      document.createElement = create;
      console.warn = warn;
    }
    expect(warnings).toHaveLength(1);
    expect(String(warnings[0]?.[0])).toContain('Design tokens');
    expect(warnings[0]?.[1]).toBeInstanceOf(Error);
  });
});

describe('sameTokenColors', () => {
  const a = { ground: 'rgb(1, 1, 1)', ink: 'rgb(2, 2, 2)' };

  it('is true for the same reading, and for two readings that agree entry by entry', () => {
    expect(sameTokenColors(TABLE, a, a)).toBe(true);
    expect(sameTokenColors(TABLE, a, { ...a })).toBe(true);
  });

  it('is false when any entry differs, or when either reading is missing', () => {
    expect(sameTokenColors(TABLE, a, { ...a, ink: 'rgb(3, 3, 3)' })).toBe(false);
    expect(sameTokenColors(TABLE, a, null)).toBe(false);
    expect(sameTokenColors(TABLE, null, a)).toBe(false);
  });
});

describe('STAGE_TOKENS', () => {
  it('names a --stage-* token, falling back to a --bf-* token, for every entry', () => {
    for (const [own, fallback] of Object.values(STAGE_TOKENS)) {
      expect(own).toMatch(/^--stage-/);
      expect(fallback).toMatch(/^--bf-/);
    }
  });
});
