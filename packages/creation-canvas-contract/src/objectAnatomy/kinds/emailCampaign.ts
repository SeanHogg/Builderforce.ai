/**
 * An email campaign: audience, email, click, landing page, lead, revenue.
 *
 * Sent and clicked come from the campaign's own counters, and only once it has started: a draft's stored zero is not a reading.
 * Nothing joins a click to a page visit, so every hop after the click is not measured.
 */
import type { JourneyChecklistItem, JourneyItemState } from '../../guidedCampaign.js';
import { boundedFlow, hop, measureOf, NOT_MEASURED, neighboursOf, objectName } from '../flow.js';
import { check, connectedPart, partOfFields, stateOf } from '../parts.js';
import { countOf, message, messageAt } from '../text.js';
import type { AnatomyBoard, AnatomyCheck, AnatomyInput, AnatomyObject, AnatomyText, FlowMeasure, ObjectAnatomy } from '../types.js';

type Input = AnatomyInput<'emailCampaign'>;

const LANDING_KINDS: ReadonlySet<string> = new Set(['website', 'prototype', 'build']);

const landingOf = (object: AnatomyObject, board: AnatomyBoard) =>
  neighboursOf(board, object.id).find(({ object: other }) => LANDING_KINDS.has(other.kind))?.object;

const audienceOf = (object: AnatomyObject, board: AnatomyBoard) =>
  neighboursOf(board, object.id).find(({ object: other }) => other.kind === 'audience')?.object;

/** What the campaign's own record says, or the card when it is the card that was told. */
function counters({ object, readings }: Input): { sent?: number; opened?: number; clicked?: number } {
  const live = readings?.live;
  if (live) return live.startedAt ? { sent: live.sent, opened: live.opened, clicked: live.clicked } : {};
  const sent = countOf(object.data.sent);
  // A card that never sent holds zeros it was created with.
  return sent ? { sent, opened: countOf(object.data.opened), clicked: countOf(object.data.clicked) } : {};
}

const results = ({ sent, opened, clicked }: ReturnType<typeof counters>): AnatomyText => ({
  join: 'items',
  list: [
    ...(sent === undefined ? [] : [message('detail.sent', { count: sent })]),
    ...(opened === undefined ? [] : [message('detail.opened', { count: opened })]),
    ...(clicked === undefined ? [] : [message('detail.clicked', { count: clicked })]),
  ],
});

/** Each checklist item, and the part it is about. */
const ITEM_PART: Readonly<Record<JourneyChecklistItem, string>> = {
  brand: 'brand', audience: 'audience', sender: 'sender', offer: 'offer', copy: 'email',
};

function journeyCheck(entry: JourneyItemState, live: boolean): AnatomyCheck {
  // The board cannot see every connected mailbox, so its "no sender" is a guess until the server answers.
  const unseen = entry.item === 'sender' && !entry.ready && !live;
  return check(entry.item, unseen ? 'unknown' : stateOf(entry.ready), {
    partId: ITEM_PART[entry.item],
    ...(entry.ready || unseen ? {} : { detail: message(`detail.${entry.reason}`) }),
  });
}

/** Server refusals that are about who the message comes from. */
const SENDER_BLOCKERS: ReadonlySet<string> = new Set(['sender', 'mailbox', 'connection', 'fromNumber']);
const EMAIL_BLOCKERS: ReadonlySet<string> = new Set(['subject', 'smsBody', 'name']);
const partOfBlocker = (code: string): string =>
  SENDER_BLOCKERS.has(code) ? 'sender' : EMAIL_BLOCKERS.has(code) ? 'email' : code === 'audience' ? 'audience' : 'results';

function journeyChecks({ readings }: Input): AnatomyCheck[] {
  const journey = readings?.journey;
  if (!journey) return Object.entries(ITEM_PART).map(([item, partId]) => check(item, 'unknown', { partId }));
  const blockers = readings?.live?.blockers;
  const { sendReadiness: send } = journey;
  const suppressionKnown = !send.blockers.includes('noSuppressionCheck');
  return [
    ...journey.checklist.items.map((entry) => (entry.item === 'sender' && blockers
      ? check('sender', stateOf(!blockers.some((code) => SENDER_BLOCKERS.has(code))), { partId: 'sender' })
      : journeyCheck(entry, blockers !== undefined))),
    check('suppression', suppressionKnown ? 'pass' : 'unknown', { partId: 'audience' }),
    check('reachable', send.blockers.includes('emptyAfterSuppression') ? 'fail'
      : stateOf(suppressionKnown && send.sendable !== undefined ? send.sendable > 0 : undefined), { partId: 'audience' }),
  ];
}

function sendChecks({ readings }: Input): AnatomyCheck[] {
  const live = readings?.live;
  if (!live) return [check('can_send', 'unknown', { partId: 'results' })];
  // `status` only says the campaign already went out, which is not a fault.
  const refusals = live.blockers.filter((code) => code !== 'status');
  const sendable = refusals.length
    ? refusals.map((code) => check(`can_send:${code}`, 'fail', { partId: partOfBlocker(code), detail: messageAt(`growth.campaigns.blocker.${code}`) }))
    : [check('can_send', 'pass', { partId: 'results' })];
  if (!live.startedAt) return sendable;
  return [...sendable, check('delivered', stateOf(live.failed === 0), {
    partId: 'results', ...(live.failed ? { detail: message('detail.failed', { count: live.failed }) } : {}),
  })];
}

export const emailCampaignAnatomy: ObjectAnatomy<'emailCampaign'> = {
  parts(input) {
    const { object, board } = input;
    const audience = audienceOf(object, board);
    const landing = landingOf(object, board);
    const counted = counters(input);
    return [
      partOfFields(object, 'audience', 'people', ['audienceName', 'audienceId'],
        audience ? { detail: objectName(audience), filled: true, objectId: audience.id } : {}),
      partOfFields(object, 'email', 'message', ['subject', 'bodyHtml', 'content']),
      partOfFields(object, 'sender', 'sender', ['fromName', 'senderIdentityId', 'mailboxConnectionId', 'connectorConnectionId']),
      partOfFields(object, 'brand', 'text', ['brandKitRef']),
      partOfFields(object, 'offer', 'target', ['offer', 'cta']),
      {
        id: 'landing', name: message('part.landing'), icon: 'page', filled: landing !== undefined,
        detail: landing ? objectName(landing) : message('value.empty'),
        ...(landing ? { objectId: landing.id, edit: { objectId: landing.id } } : {}),
      },
      {
        id: 'results', name: message('part.results'), icon: 'number', filled: counted.sent !== undefined,
        detail: counted.sent === undefined ? message('detail.not_sent') : results(counted),
      },
      ...connectedPart(object, board, new Set([audience?.id, landing?.id].filter((id) => id !== undefined))),
    ];
  },

  flow(input) {
    const landing = landingOf(input.object, input.board);
    const { sent, clicked } = counters(input);
    const arrived: FlowMeasure = NOT_MEASURED;
    return boundedFlow([
      { id: 'audience', label: message('part.audience'), kind: 'participant', partId: 'audience' },
      { id: 'email', label: message('part.email'), kind: 'participant', partId: 'email' },
      { id: 'click', label: message('flow.click'), kind: 'participant', partId: 'results' },
      { id: 'landing', label: landing ? objectName(landing) : message('part.landing'), kind: 'participant', partId: 'landing', ...(landing ? { objectId: landing.id } : {}) },
      { id: 'lead', label: message('flow.lead'), kind: 'participant' },
      { id: 'revenue', label: message('flow.revenue'), kind: 'participant' },
    ], [
      hop('audience', 'email', 'send', measureOf(sent), message('flow.sent')),
      hop('email', 'click', 'click', measureOf(clicked), message('flow.clicked')),
      hop('click', 'landing', 'visit', arrived, message('flow.visited')),
      hop('landing', 'lead', 'convert', arrived, message('flow.signedUp')),
      hop('lead', 'revenue', 'buy', arrived, message('flow.bought')),
    ]);
  },

  checks: (input) => [...journeyChecks(input), ...sendChecks(input)],
};
