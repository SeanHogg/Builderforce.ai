import { describe, expect, it } from 'vitest';
import { RUN_DELTA_NAMESPACE, labelKey, ruleLabel, runDeltaLabels } from '@builderforce/knowledge-graph-view';
import { BUILT_IN_RULES, DELTA_CONFIG_RULE, FACT_FINDING_KINDS, TEST_INTEGRITY_RULES } from '@builderforce/agent-tools/run-delta';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';

/**
 * Regression: a rule label present in every `runDelta.rules.*` catalog still rendered as its raw id
 * (`kind-switch`) because the ONE catalog walker projects only the keys named by
 * `DEFAULT_RUN_DELTA_LABELS`. Catalog parity cannot catch that, so this resolves every engine rule id
 * through the real host projection (`runDeltaLabels`) and `ruleLabel`, against every locale.
 */

type Tree = { [key: string]: unknown };
const CATALOGS = { en, zh, es, fr, de } as unknown as Record<string, Tree>;

const read = (catalog: Tree) => (key: string): unknown =>
  key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Tree)[part] : undefined), catalog[RUN_DELTA_NAMESPACE]);

/** The engine's own rule registries: every rule id a finding can carry. */
const ENGINE_RULE_IDS = [
  ...new Set([...BUILT_IN_RULES.map((r) => r.id), ...TEST_INTEGRITY_RULES, DELTA_CONFIG_RULE, ...Object.keys(FACT_FINDING_KINDS)]),
];

/** The engineering-standards rules added with the standards ledger. */
const STANDARDS_RULE_IDS = ['regression-test-missing', 'kind-switch', 'presentational-impure', 'hardcoded-ui-string', 'hardcoded-colour'];

describe('runDelta rule labels resolve through the host projection', () => {
  it('registers the engineering-standards rules in the engine', () => {
    expect(ENGINE_RULE_IDS).toEqual(expect.arrayContaining(STANDARDS_RULE_IDS));
  });

  it.each(Object.keys(CATALOGS))('%s: ruleLabel renders the catalog label for every engine rule id', (locale) => {
    const catalog = read(CATALOGS[locale]!);
    const labels = runDeltaLabels(catalog);
    const unresolved = ENGINE_RULE_IDS.filter((id) => {
      const expected = catalog(`rules.${labelKey(id)}`);
      return typeof expected !== 'string' || ruleLabel(labels, id) !== expected || ruleLabel(labels, id) === id;
    });
    expect(unresolved, `${locale}.json rules shown raw or off-catalog`).toEqual([]);
  });

  it.each(['zh', 'es', 'fr', 'de'])('%s: the engineering-standards rules render translated, not in English', (locale) => {
    const english = runDeltaLabels(read(CATALOGS.en!));
    const labels = runDeltaLabels(read(CATALOGS[locale]!));
    for (const id of STANDARDS_RULE_IDS) {
      expect(ruleLabel(labels, id), `${locale} ${id}`).not.toBe(id);
      expect(ruleLabel(labels, id), `${locale} ${id}`).not.toBe(ruleLabel(english, id));
    }
  });
});
