import type { Finding } from './engine.js';
interface FrontendRule { id: string; scope: 'repo'; message: string; lines(file: string, code: string): number[] }
export const frontendRules: FrontendRule[];
export function frontendFindings(file: string, text: string, rules?: FrontendRule[]): Finding[];
