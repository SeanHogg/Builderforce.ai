/**
 * One cadence step, sent to one person: what `sequenceRunner` calls for every step that is due.
 */
import type { SequenceChannel, SequenceEnrolment } from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionObjects } from '../../infrastructure/database/schema';
import { sendFromMailbox } from '../mailbox/mailboxService';
import { suppressionKey } from '../marketing/suppression';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { bareAddress } from '../shared/contactAddress';
import { publishSocialPost, resolvePublishableAccounts } from '../social/socialService';

/** What one channel's dispatch reports back. Mirrors `MailboxSendResult`'s contract
 *  deliberately: `retryable` is the only field the cursor logic reads. */
export interface DispatchResult {
  ok: boolean;
  retryable: boolean;
  detail: string;
  /** The contact is on a do-not-contact list — a stop, whose log row must not name them. */
  suppressed?: true;
}

/** Substitute the two placeholders a cadence step may carry. Deliberately two and not a
 *  template language: `{{name}}` and `{{company}}` are what a first-touch email actually
 *  personalises, and a full expression evaluator in an outbound send path is a way to leak
 *  whatever the evaluator can reach. */
function render(template: string, enrolment: SequenceEnrolment): string {
  const firstName = enrolment.name.split(/\s+/)[0] ?? '';
  return template
    .replaceAll('{{name}}', enrolment.name)
    .replaceAll('{{firstName}}', firstName)
    .replaceAll('{{contact}}', enrolment.contactRef);
}

/** A cadence body is authored as plain text. Escaped before it becomes HTML, because a
 *  seller typing `<3` into a step must not produce a broken tag in a real buyer's inbox. */
function toHtml(body: string): string {
  const escaped = body
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return escaped.split(/\n{2,}/).map((para) => `<p>${para.replaceAll('\n', '<br>')}</p>`).join('');
}

/**
 * Send one step to one person.
 *
 * Every channel resolves to a port that already exists. `call`, `sms` and `task` land as a
 * task CARD rather than pretending to dial: a runner that silently did nothing for three of
 * five channels would be worse than one that says "somebody has to make this call", and a
 * card on the board is exactly that statement, in the place the seller already is.
 */
export async function dispatchSequenceStep(
  db: Db,
  env: Env,
  context: {
    tenantId: number; sessionId: string; sequenceTitle: string;
    mailboxId: number | null; socialConnectionIds: string[];
    taskX: number; taskY: number;
    /** {@link suppressionKey}s of the do-not-contact contacts among this tick's recipients. */
    suppressed: ReadonlySet<string>;
  },
  step: { channel: SequenceChannel; subject: string; body: string },
  enrolment: SequenceEnrolment,
): Promise<DispatchResult> {
  const subject = render(step.subject, enrolment);
  const body = render(step.body, enrolment);

  // Before ANY channel: a suppressed person is not contacted whatever the step is, and the
  // stop must not wait for a mailbox to be connected or a card to be created.
  const contact = suppressionKey(enrolment.contactRef);
  if (contact !== null && context.suppressed.has(contact)) {
    return { ok: false, retryable: false, suppressed: true, detail: 'Contact is on a do-not-contact list; the sequence stopped for this contact.' };
  }

  if (step.channel === 'email') {
    if (!context.mailboxId) {
      return { ok: false, retryable: false, detail: 'No mailbox is connected to send from.' };
    }
    const result = await sendFromMailbox(db, env, context.tenantId, context.mailboxId, {
      to: bareAddress(enrolment.contactRef),
      subject: subject || context.sequenceTitle,
      html: toHtml(body),
      text: body,
    });
    return result.ok
      ? { ok: true, retryable: false, detail: result.id ?? '' }
      : { ok: false, retryable: result.retryable, detail: result.error };
  }

  if (step.channel === 'social') {
    const accounts = await resolvePublishableAccounts(db, env, context.tenantId, context.socialConnectionIds);
    if (accounts.length === 0) {
      return { ok: false, retryable: false, detail: 'No publishable social account is connected.' };
    }
    const outcome = await publishSocialPost(db, env, context.tenantId, accounts[0]!, { text: body }, 'agent');
    return outcome.ok
      ? { ok: true, retryable: false, detail: '' }
      : { ok: false, retryable: outcome.retryable, detail: outcome.error };
  }

  // call | sms | task — a person still has to do it, so it becomes a `task` CARD on the
  // same board.
  //
  // Not a `tasks` row in the delivery domain, and the reason is a bounded-context one
  // rather than a convenience: `tasks` belongs to a PROJECT and is the unit a sprint,
  // a burndown and an agent dispatch are computed over. "Ring this prospect on Thursday"
  // is not delivery work, has no project, and would distort every one of those readings.
  // The board the cadence lives on is where the seller already is, and a card there is
  // visible, assignable and connectable to the deal — which is what the request actually
  // needs.
  try {
    const objectId = crypto.randomUUID();
    const title = `${step.channel === 'call' ? 'Call' : step.channel === 'sms' ? 'Text' : 'Follow up with'} ${enrolment.name || enrolment.contactRef}`;
    await db.insert(creationSessionObjects).values({
      id: objectId,
      sessionId: context.sessionId,
      kind: 'task',
      // Placed below the cadence card rather than at the origin, so a week of manual steps
      // does not stack every card on top of the first one.
      canvasData: { x: context.taskX, y: context.taskY, w: 280, h: 180 },
      content: {
        kind: 'task',
        title,
        status: 'To do',
        subtitle: context.sequenceTitle,
        description: [subject, body, `Contact: ${enrolment.contactRef}`].filter(Boolean).join('\n\n'),
        priority: 'medium',
      },
      searchText: `${title} ${enrolment.contactRef}`.slice(0, 2000),
    });
    return { ok: true, retryable: false, detail: objectId };
  } catch (error) {
    reportCaughtError(error, { source: 'application/sales/sequenceDispatch.ts', operation: `dispatch:${step.channel}` });
    return { ok: false, retryable: true, detail: 'Could not create the follow-up card.' };
  }
}
