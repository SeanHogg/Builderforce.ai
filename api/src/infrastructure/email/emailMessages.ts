/**
 * THE server-side message catalog for transactional + lifecycle email.
 *
 * One registry, every template, every locale. Templates read from here and NOWHERE
 * else — there is deliberately no per-template locale map, because the moment a
 * second one exists the two drift and a user gets a half-translated mail.
 *
 * `EmailCopy` (`emailCopyTypes.ts`) is an exhaustive interface rather than a loose
 * record, so `Record<EmailLocale, EmailCopy>` makes the compiler the completeness
 * check: adding a string to the interface fails the build until all five locale
 * modules (`emailCopyEn/Zh/Es/Fr/De.ts`) have it. That is the whole reason the shape is
 * typed this tightly — a missing key must be a compile error, never a silently-English
 * line in a Chinese email.
 *
 * Interpolation uses the same `{{Name}}` placeholders the HTML templates already
 * use, so a translated string flows through the existing `render()` pass and gets
 * the same HTML escaping. Never pre-interpolate a value into a catalog string.
 *
 * A note on what is NOT here: the scheduled-report SUMMARY table derives its row
 * labels from arbitrary report data keys at runtime (`humanizeKey`), so those
 * cannot be translated ahead of time. The report's CHROME — intro, section
 * titles, known column headers, CTA — is translated in the locale modules; unknown
 * data keys stay as authored. That boundary is intentional and is the only
 * untranslated text a recipient can see.
 */

import { DEFAULT_EMAIL_LOCALE, type EmailLocale } from './emailLocale';
import type { EmailCopy } from './emailCopyTypes';
import { en } from './emailCopyEn';
import { zh } from './emailCopyZh';
import { es } from './emailCopyEs';
import { fr } from './emailCopyFr';
import { de } from './emailCopyDe';

export type { EmailCopy, NextStepsCopy } from './emailCopyTypes';

/**
 * The catalog. Typed as `Record<EmailLocale, EmailCopy>` on purpose: this is the
 * declaration that makes an untranslated string a build failure.
 */
export const EMAIL_MESSAGES: Record<EmailLocale, EmailCopy> = { en, zh, es, fr, de };

/**
 * The ONE accessor every template uses. Falls back to English for a locale that
 * somehow escaped narrowing (defensive — `EmailLocale` should make it impossible),
 * so a bad locale can degrade to English but never render `undefined` into a mail.
 */
export function emailCopy(locale: EmailLocale): EmailCopy {
  return EMAIL_MESSAGES[locale] ?? EMAIL_MESSAGES[DEFAULT_EMAIL_LOCALE];
}

/**
 * THE `{{Placeholder}}` substitution. One implementation, because every template
 * in the codebase interpolates the same marker and three copies of
 * `replaceAll('{{K}}', v)` is three chances to differ on the marker syntax.
 *
 * Substitutes VERBATIM and escapes nothing — catalog copy legitimately contains
 * markup, so escaping here would print the tags. Callers decide: `EmailService`'s
 * `render()` escapes each value first, and `shareInvitationMailer` escapes the
 * whole composed sentence afterwards. Never interpolate an unescaped
 * recipient-supplied value into a string that is then emitted as HTML.
 */
export function fillCopy(template: string, vars: Record<string, string | number> = {}): string {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.replaceAll(`{{${key}}}`, String(value)),
    template,
  );
}
