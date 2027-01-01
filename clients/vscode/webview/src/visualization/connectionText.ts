/** Small text helpers of the Connections page. */
export type Translate = (key: string, fallback: string) => string;
export const fill = (text: string, values: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (all, name: string) => values[name] ?? all);
export const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
