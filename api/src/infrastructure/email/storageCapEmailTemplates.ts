/**
 * Registry entry for the storage-allowance notice: the 80% and 100% mail to a workspace's
 * owners (zero-cost-platform §3.3). A pure composer keyed by template id; see
 * `emailTemplateRegistry`. The usage figures are server-controlled numbers, so they are
 * interpolated with `fill` (no escaping pass needed).
 */
import { formatBytes } from '@builderforce/format-bytes';
import { cta, fill, greeting, MUTED, p } from './emailChrome';
import type { EmailComposer, EmailTemplateRegistry } from './emailTemplateTypes';

const storageCapNotice: EmailComposer<'storageCapNotice'> = (copy, { threshold, usedBytes, capBytes, appBaseUrl }) => {
  const atCap = threshold === 100;
  const vars = { Used: formatBytes(usedBytes), Cap: formatBytes(capBytes), Percent: String(threshold) };
  return {
    subject: fill(atCap ? copy.storageCap.subject100 : copy.storageCap.subject80, vars),
    body: greeting(copy, false)
      + p(fill(atCap ? copy.storageCap.intro100 : copy.storageCap.intro80, vars))
      + p(fill(copy.storageCap.usage, vars))
      + (atCap ? p(copy.storageCap.impact100) : '')
      + cta(`${appBaseUrl}/settings/billing`, copy.storageCap.cta)
      + p(copy.storageCap.note, MUTED),
  };
};

export const STORAGE_CAP_EMAIL_TEMPLATES: Pick<EmailTemplateRegistry, 'storageCapNotice'> = { storageCapNotice };
