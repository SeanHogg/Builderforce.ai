/**
 * Registry entry for the AI-credit notice: the 80% and 100% mail to a workspace's owners
 * (zero-cost-platform §2.1). A pure composer keyed by template id; see `emailTemplateRegistry`.
 * The credit figures are server-controlled numbers, so they are interpolated with `fill`.
 */
import { cta, fill, greeting, MUTED, p } from './emailChrome';
import type { EmailComposer, EmailTemplateRegistry } from './emailTemplateTypes';

const credits = (value: number): string => Math.max(0, Math.round(value)).toLocaleString('en-US');

const creditCapNotice: EmailComposer<'creditCapNotice'> = (copy, { threshold, remainingCredits, allowanceCredits, appBaseUrl }) => {
  const atCap = threshold === 100;
  const vars = { Remaining: credits(remainingCredits), Allowance: credits(allowanceCredits), Percent: String(threshold) };
  return {
    subject: fill(atCap ? copy.creditCap.subject100 : copy.creditCap.subject80, vars),
    body: greeting(copy, false)
      + p(fill(atCap ? copy.creditCap.intro100 : copy.creditCap.intro80, vars))
      + p(fill(copy.creditCap.usage, vars))
      + (atCap ? p(copy.creditCap.impact100) : '')
      + cta(`${appBaseUrl}/settings/billing`, copy.creditCap.cta)
      + p(copy.creditCap.note, MUTED),
  };
};

export const CREDIT_CAP_EMAIL_TEMPLATES: Pick<EmailTemplateRegistry, 'creditCapNotice'> = { creditCapNotice };
