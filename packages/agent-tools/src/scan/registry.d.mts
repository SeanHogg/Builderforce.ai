export type Scope = 'repo' | 'diff' | 'product';
export function registerRules<T extends { id: string; scope: Scope }>(rows: T[]): T[];
export function compareBaseline(keys: Iterable<string>, baseline: ReadonlySet<string>): { added: string[]; stale: string[] };
export function findingKey(finding: import('./engine.js').Finding): string;
export function baselineKeys(text: string): Set<string>;
