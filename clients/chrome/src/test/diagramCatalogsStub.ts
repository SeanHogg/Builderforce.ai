/**
 * The test stand-in for `virtual:rovr-diagram-catalogs` (served by `build.mjs` from the web's `common.diagram*`
 * keys): empty per locale, so every diagram label falls back to brain-ui's English default. Aliased in `vitest.config.ts`.
 */
const catalogs: Record<'en' | 'de' | 'es' | 'fr' | 'zh', Record<string, string>> = { en: {}, de: {}, es: {}, fr: {}, zh: {} };
export default catalogs;
