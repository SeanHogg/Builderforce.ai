/** Supported locales for diagnostics and API email. */
export const TOOL_LOCALES = ['en', 'zh', 'es', 'fr', 'de'] as const;
export type ToolLocale = (typeof TOOL_LOCALES)[number];
export const DEFAULT_TOOL_LOCALE: ToolLocale = 'en';
