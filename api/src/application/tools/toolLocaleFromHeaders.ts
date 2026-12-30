import { localeFromHeaders } from '../../infrastructure/email/emailLocale';
import { DEFAULT_TOOL_LOCALE, type ToolLocale } from '@builderforce/agent-tools/diagnostic-locales';

/**
 * The language a request is asking for, narrowed to a locale the tools can be
 * rendered in.
 *
 * Lives in the APPLICATION layer, not in the route, for two reasons. The route
 * layer must not reach into `infrastructure/` (the layering guard enforces it),
 * and more importantly the chain itself is a decision — explicit header, then
 * the NEXT_LOCALE cookie, then `Accept-Language` — that email already makes the
 * same way. Two copies of that chain is two chances to order it differently and
 * serve a visitor a diagnostic in a language they did not pick.
 */
export function toolLocaleFromHeaders(hints: {
  explicit?: string | null;
  cookie?: string | null;
  acceptLanguage?: string | null;
}): ToolLocale {
  return localeFromHeaders(hints) ?? DEFAULT_TOOL_LOCALE;
}
