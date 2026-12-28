import type { Finding } from './engine.js';
export const syntaxRules: {id: string; scope: 'repo'; message: string}[];
export function syntaxCandidate(file: string, text: string): boolean;
export function syntaxFindings(file: string, text: string, result: { program: unknown; comments?: readonly unknown[] | null }): Finding[];
export function syntaxCollector(texts: ReadonlyMap<string, string>, guards: boolean, graph: boolean, snapshot?: ReadonlyMap<string, string>, enabled?: (id: string) => boolean): {
  finish(): Finding[];
  pending: Set<string>;
  imports: Map<string, string[]>;
  findings: Finding[];
  consume(file: string, text: string, result: { program: unknown; comments?: readonly unknown[] | null }): void;
};
