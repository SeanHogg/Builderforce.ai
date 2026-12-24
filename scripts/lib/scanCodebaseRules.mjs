/** The rules scan-codebase does not run on a whole tree, with the reason each is listed as skipped in the summary. */

/** Rules that compare a before and an after side: on an all-added tree they have nothing to compare, so they are not run. */
export const SKIPPED_RUN_DELTA_RULES = {
  'assertion-edited-with-impl': 'compares a test edit against an implementation edit (needs a real diff)',
  'assertions-reduced': 'compares assertion counts before vs after',
  'api-breaking': 'compares exported signatures before vs after',
  'method-widened': 'compares an HTTP route/method set before vs after',
  'guard-removed': 'a guard removed between sides',
  'guard-weakened': 'a guard replaced by a weaker one between sides',
  'entry-removed': 'an entry point removed between sides',
  'test-deleted': 'a test file deleted between sides',
  'snapshot-updated-with-impl': 'a snapshot changed alongside implementation',
  'matcher-weakened': 'a matcher weakened between sides',
  'timeout-raised': 'a timeout raised between sides',
  'delta-config-changed': 'the repo gate config edited by a run',
  'out-of-scope-change': 'needs the run plan',
  'error-handling-removed': 'error handling removed between sides',
  'timeout-retry-changed': 'a timeout/retry changed between sides',
  'engines-changed': 'engines field changed between sides',
  'route-schema-changed': 'a route schema changed between sides',
  'force-push': 'a git operation, not source text',
  'env-var-added': 'informational: every process.env read is "added" on an all-added tree (config inventory, not a defect)',
  'untested-change': 'a change-vs-test correlation: on an all-added tree it flags every source file without a sibling test (coverage inventory, not a defect)',
  'api-added': 'informational: on an all-added tree every export is "added" (surface inventory, not a defect)',
  'entry-added': 'informational: every entry point is "added" on an all-added tree',
  'capability-added': 'informational: every capability use is "added" on an all-added tree',
  'infra-surface-added': 'informational: every infra surface is "added" on an all-added tree',
};

/** builderforce-memory's knowledge rules: they need a fact graph seeded from a built knowledge index, which a tree scan lacks. */
export const SKIPPED_KNOWLEDGE_RULES = ['god-module', 'io-in-loop', 'cycle', 'clone', 'stale', 'partition'];
export const KNOWLEDGE_SKIP_REASON = 'runs over a fact graph seeded from a built knowledge index (builderforce-memory dist + a seeded store); none is available to a plain tree scan';
