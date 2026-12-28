import type { Finding } from './engine.js';

interface ProjectRule {
  id: string;
  scope: 'repo';
  whole?: boolean;
  prepare?: unknown;
  support?(path: string): boolean;
  accepts(path: string): boolean;
  ready?(texts: ReadonlyMap<string, string>): boolean;
  retain?(path: string, text: string): boolean;
}
export const apiRules: ProjectRule[];
export const webRules: ProjectRule[];
export const projectRules: ProjectRule[];
export function projectRows(rule: ProjectRule, texts: ReadonlyMap<string, string>, cache?: Map<unknown, unknown>): Finding[];
export function supportingFile(path: string): boolean;
export const supportLimit: number;
