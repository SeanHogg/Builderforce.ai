/** builderforce-memory's knowledge rules: they need a fact graph seeded from a built knowledge index, which a tree scan lacks. */
export const SKIPPED_KNOWLEDGE_RULES = ['god-module', 'io-in-loop', 'cycle', 'clone', 'stale', 'partition'];
export const KNOWLEDGE_SKIP_REASON = 'runs over a fact graph seeded from a built knowledge index (builderforce-memory dist + a seeded store); none is available to a plain tree scan';
