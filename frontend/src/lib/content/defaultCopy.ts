import { createTranslator } from 'next-intl';
import { defaultCatalog } from '@/i18n/catalog';
import { DEFAULT_LOCALE } from '@/i18n/config';
import type { CopyReader } from './copy';

/**
 * A {@link CopyReader} bound to the DEFAULT locale's catalog, for STATICALLY
 * rendered routes (`/`, `/login`, `/register`, the `/projects` layout).
 *
 * Why not `getTranslations()`: it reads the locale cookie, which turns a static
 * route into a per-request function, which is exactly what a static route is not.
 * A static route has
 * no request locale to honour in the first place: its HTML is rendered once, in
 * the default locale, so its JSON-LD is too. Routes that are already dynamic
 * (`/product`, `/compare`, `/evermind`, `/integrations/*`) resolve the request's
 * locale and never use this.
 *
 * The translator is built on first READ, not at import. The default catalog is always
 * bundled, so the reader is synchronous everywhere.
 */
let translator: CopyReader | null = null;
function reader(): CopyReader {
  translator ??= createTranslator({ locale: DEFAULT_LOCALE, messages: defaultCatalog() }) as unknown as CopyReader;
  return translator;
}

export const defaultCopy: CopyReader = Object.assign(
  (key: string, values?: Record<string, string | number>) => reader()(key, values),
  { raw: (key: string) => reader().raw(key) },
);
