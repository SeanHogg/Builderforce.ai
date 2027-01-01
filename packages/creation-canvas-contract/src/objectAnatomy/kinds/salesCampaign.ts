/** A sales campaign: one market, one message, one owner, and the replies that became meetings. Read from the card alone. */
import { isAuthored } from '../../canvasAuthoringGates.js';
import { boundedFlow, hop, measureOf, neighboursOf } from '../flow.js';
import { check, connectedPart, partOfFields, partOfObject, stateOf } from '../parts.js';
import { countOf, message } from '../text.js';
import type { AnatomyInput, ObjectAnatomy } from '../types.js';

const meetingsOf = ({ object, board }: AnatomyInput) => {
  const ids = new Set<string>();
  return neighboursOf(board, object.id).flatMap(({ object: other }) => {
    if (other.kind !== 'salesMeeting' || ids.has(other.id)) return [];
    ids.add(other.id);
    return [other];
  });
};

/** A card that never sent holds the zeros it was created with. */
const sentOf = ({ object }: AnatomyInput): number | undefined => countOf(object.data.sent) || undefined;

export const salesCampaignAnatomy: ObjectAnatomy<'salesCampaign'> = {
  parts(input) {
    const { object, board } = input;
    const meetings = meetingsOf(input);
    const sent = sentOf(input);
    const replies = sent === undefined ? undefined : countOf(object.data.replies);
    return [
      partOfFields(object, 'market', 'target', ['market']),
      partOfFields(object, 'message', 'message', ['subject', 'content']),
      partOfFields(object, 'owner', 'sender', ['ownerUserId']),
      partOfFields(object, 'schedule', 'date', ['scheduledAt']),
      {
        id: 'results', name: message('part.results'), icon: 'number', filled: sent !== undefined,
        detail: sent === undefined ? message('detail.not_sent') : {
          join: 'items',
          list: [message('detail.sent', { count: sent }), ...(replies === undefined ? [] : [message('detail.replies', { count: replies })])],
        },
      },
      {
        id: 'meetings', name: message('part.meetings'), icon: 'people', filled: meetings.length > 0,
        detail: message('value.items', { count: meetings.length }),
        ...(meetings.length ? { children: meetings.map((meeting) => partOfObject(meeting, 'people')) } : {}),
      },
      ...connectedPart(object, board, new Set(meetings.map(({ id }) => id))),
    ];
  },

  flow(input) {
    const sent = sentOf(input);
    return boundedFlow([
      { id: 'market', label: message('part.market'), kind: 'participant', partId: 'market' },
      { id: 'message', label: message('part.message'), kind: 'participant', partId: 'message' },
      { id: 'reply', label: message('flow.reply'), kind: 'participant', partId: 'results' },
      { id: 'meeting', label: message('flow.meeting'), kind: 'participant', partId: 'meetings' },
    ], [
      hop('market', 'message', 'send', measureOf(sent), message('flow.sent')),
      hop('message', 'reply', 'reply', measureOf(sent === undefined ? undefined : input.object.data.replies), message('flow.replied')),
      // A meeting card says who it is with, not which reply led to it.
      hop('reply', 'meeting', 'book', undefined, message('flow.booked')),
    ]);
  },

  checks(input) {
    const { data } = input.object;
    return [
      check('market', stateOf(isAuthored(data.market)), { partId: 'market' }),
      check('subject', stateOf(isAuthored(data.subject)), { partId: 'message' }),
      check('owner', stateOf(isAuthored(data.ownerUserId)), { partId: 'owner' }),
      check('schedule', stateOf(isAuthored(data.scheduledAt) || sentOf(input) !== undefined), { partId: 'schedule' }),
    ];
  },
};
