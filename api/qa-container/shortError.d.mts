/** Types for shortError.mjs, for TypeScript consumers (qa-e2e has no `allowJs`). */
export function readJson<T>(res: { status: number; json(): Promise<unknown> }, route: string): Promise<T>;
export function firstLine(error: unknown): string;
export function withShortError<T>(failed: string, step: () => Promise<T>): Promise<T>;
export function typeInto(field: { fill(value: string): Promise<void> }, name: string, value: string): Promise<void>;
