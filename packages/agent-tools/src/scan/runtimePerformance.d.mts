import type { Finding } from './engine.js';
export const runtimePerformanceRules: readonly { id: string; scope: 'product'; metric: string }[];
export function runtimeFindings(metrics: unknown, file: string): (Finding & { target: string; actual: number; limit: number })[];
