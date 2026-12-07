/**
 * Registry entry for the plan-change notice: the one-time mail to a paid workspace's owners
 * telling them when their subscription moves to the new price and limits. A pure composer keyed
 * by template id; see `emailTemplateRegistry`. The copy states no price and no limit: both live
 * on the pricing page, which the button opens.
 */
import { cta, fill, greeting, MUTED, p } from './emailChrome';
import type { EmailComposer, EmailTemplateRegistry } from './emailTemplateTypes';

/** The paid plans' display names: the one table, shared with the token-budget upgrade nudge. */
export const PLAN_NAME = { pro: 'Pro', teams: 'Teams' } as const;

/** `2027-01-10T00:00:00Z` -> `2027-01-10`: the renewal day, in UTC, locale-neutral. */
export function formatNoticeDate(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

const planChangeNotice: EmailComposer<'planChangeNotice'> = (copy, { plan, effectiveDate, appBaseUrl, managedAgentHost }) => {
  const vars = { Plan: PLAN_NAME[plan], Date: formatNoticeDate(effectiveDate) };
  return {
    subject: fill(copy.planChange.subject, vars),
    body: greeting(copy, false)
      + p(fill(copy.planChange.intro, vars))
      + p(fill(copy.planChange.schedule, vars))
      + (managedAgentHost ? p(copy.planChange.managedAgentHost) : '')
      + p(copy.planChange.nothingToDo)
      + cta(`${appBaseUrl}/pricing`, copy.planChange.cta)
      + p(copy.planChange.note, MUTED),
  };
};

export const PLAN_CHANGE_EMAIL_TEMPLATES: Pick<EmailTemplateRegistry, 'planChangeNotice'> = { planChangeNotice };
