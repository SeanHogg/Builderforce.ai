import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * UX-G017: the Work Inbox seed prompts in `extension.ts` pass builtin tool ids as `{n}` arguments to `vscode.l10n.t`,
 * so translators never see (or mistranslate) a tool id. Each key below is copied from its call site with the ids it passes;
 * the first test proves the call site still reads exactly that way.
 */
const SEED_PROMPTS: ReadonlyArray<{ key: string; toolIds: readonly string[] }> = [
  {
    key: "Review my open pull requests: use {0} to list them, summarize each PR's status and any failing CI checks, and flag anything stale or blocked so I can triage.",
    toolIds: ['repos.list_pull_requests'],
  },
  {
    key: 'Show my unresolved production errors using {0} (most impactful first). For the top one, get its details with {1}, then {2} the culprit and propose a fix.',
    toolIds: ['quality.list_error_groups', 'quality.get_error_group', 'search_code/read_file'],
  },
  {
    key: 'Review my current changes with {0} and {1}, then commit them on a new branch, push, and open a pull request. Confirm the branch name and PR title with me first.',
    toolIds: ['git_status', 'git_diff'],
  },
];

const LOCALES = ['de', 'es', 'fr', 'zh-cn'] as const;

const extensionSource = readFileSync(new URL('./extension.ts', import.meta.url), 'utf8');

function readBundle(suffix: string): Record<string, string> {
  return JSON.parse(readFileSync(new URL(`../l10n/bundle.l10n${suffix}.json`, import.meta.url), 'utf8')) as Record<string, string>;
}

/** Every literal a tool id contributes: the whole id plus each `/`-separated part (`search_code/read_file`). */
function toolLiterals(toolIds: readonly string[]): string[] {
  return [...new Set(toolIds.flatMap((id) => [id, ...id.split('/')]))];
}

function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\d+)\}/g)].map((m) => m[0]))].sort();
}

describe('seed prompt tool ids (UX-G017)', () => {
  it('regression: each seed prompt call site passes its tool ids as l10n arguments', () => {
    for (const { key, toolIds } of SEED_PROMPTS) {
      const call = `vscode.l10n.t(${JSON.stringify(key)}, ${toolIds.map((id) => JSON.stringify(id)).join(', ')})`;
      expect(extensionSource, key).toContain(call);
    }
  });

  it('regression: no seed prompt key embeds a tool id, and each key has one {n} per tool id', () => {
    for (const { key, toolIds } of SEED_PROMPTS) {
      for (const literal of toolLiterals(toolIds)) expect(key, literal).not.toContain(literal);
      expect(placeholders(key)).toEqual(toolIds.map((_, i) => `{${i}}`));
    }
  });

  it('regression: the source bundle carries every seed prompt key unchanged', () => {
    const source = readBundle('');
    for (const { key } of SEED_PROMPTS) expect(source[key], key).toBe(key);
  });

  for (const locale of LOCALES) {
    it(`regression: the ${locale} bundle translates every seed prompt with the same placeholders and no tool id`, () => {
      const bundle = readBundle(`.${locale}`);
      for (const { key, toolIds } of SEED_PROMPTS) {
        const translation = bundle[key];
        expect(translation, key).toBeTypeOf('string');
        expect(translation!.trim(), key).not.toBe('');
        expect(placeholders(translation!), key).toEqual(placeholders(key));
        for (const literal of toolLiterals(toolIds)) expect(translation, literal).not.toContain(literal);
      }
    });
  }
});
