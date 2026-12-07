/**
 * THE email template registry — data keyed by template id.
 *
 * A template is one pure composer `(catalogCopy, input, recipient) => ComposedEmail`.
 * `composeEmail` is the only place the locale's catalog copy is opened for a platform
 * template, so no sender spells `emailCopy(locale)` itself. Adding a template is one
 * input shape in `emailTemplateTypes`, one composer, and one `sendTemplate` call.
 */

import { ACCOUNT_EMAIL_TEMPLATES } from './accountEmailTemplates';
import type { EmailLocale } from './emailLocale';
import { emailCopy, type EmailCopy } from './emailMessages';
import type {
  ComposedEmail, EmailTemplateId, EmailTemplateInputs, EmailTemplateRegistry,
} from './emailTemplateTypes';
import { OPS_EMAIL_TEMPLATES } from './opsEmailTemplates';
import { STORAGE_CAP_EMAIL_TEMPLATES } from './storageCapEmailTemplates';
import { CREDIT_CAP_EMAIL_TEMPLATES } from './creditCapEmailTemplates';
import { API_WALLET_EMAIL_TEMPLATES } from './apiWalletEmailTemplates';
import { PLAN_CHANGE_EMAIL_TEMPLATES } from './planChangeEmailTemplates';

export const EMAIL_TEMPLATES: EmailTemplateRegistry = {
  ...API_WALLET_EMAIL_TEMPLATES,
  ...ACCOUNT_EMAIL_TEMPLATES,
  ...OPS_EMAIL_TEMPLATES,
  ...STORAGE_CAP_EMAIL_TEMPLATES,
  ...CREDIT_CAP_EMAIL_TEMPLATES,
  ...PLAN_CHANGE_EMAIL_TEMPLATES,
};

/** Compose a registered template for a locale. Returns the catalog copy too, because `deliver` renders the footer from it. */
export function composeEmail<K extends EmailTemplateId>(
  id: K,
  locale: EmailLocale,
  to: string,
  input: EmailTemplateInputs[K],
): ComposedEmail & { copy: EmailCopy } {
  const copy = emailCopy(locale);
  const composer = EMAIL_TEMPLATES[id] as (c: EmailCopy, i: EmailTemplateInputs[K], t: string) => ComposedEmail;
  return { ...composer(copy, input, to), copy };
}
