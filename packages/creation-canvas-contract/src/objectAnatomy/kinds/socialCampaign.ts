/** A social campaign: one piece of copy, and one post per account it goes to. Post status and refusals are the server's. */
import type { SocialCampaignReadings } from '../readings.js';
import { boundedFlow, hop, NOT_MEASURED } from '../flow.js';
import { check, connectedPart, MAX_CHILDREN, partOfFields, stateOf } from '../parts.js';
import { literal, message, messageAt, nameOr, quote } from '../text.js';
import type { AnatomyCheck, AnatomyText, ObjectAnatomy, ObjectPart } from '../types.js';

type Live = NonNullable<SocialCampaignReadings['live']>;
type Post = Live['posts'][number];
type Blocker = Live['blockers'][number];

/** The card's own words for a post's status. An upload whose progress is unknown is still processing, not at 0%. */
function statusText({ status, uploadPercent }: Post): AnatomyText {
  if (status !== 'uploading') return messageAt(`creationCanvas.node.socialStatus.${status}`);
  return uploadPercent === null
    ? messageAt('creationCanvas.node.socialStatus.pending')
    : messageAt('creationCanvas.node.socialStatus.uploading', { percent: uploadPercent });
}

const accountOf = (post: Post): AnatomyText => nameOr(post.accountName, literal(post.network));

const postPart = (post: Post): ObjectPart => ({
  id: `post:${post.id}`, name: accountOf(post), icon: 'message', filled: true,
  detail: post.error
    ? { join: 'sentences', list: [statusText(post), quote(post.error)] }
    : { join: 'items', list: [literal(post.network), statusText(post)] },
});

const PART_OF_BLOCKER: Readonly<Record<string, string>> = { noCopy: 'copy', needsMedia: 'media' };

const blockerCheck = (blocker: Blocker, index: number): AnatomyCheck => check(`can_publish:${blocker.code}:${index}`, 'fail', {
  partId: PART_OF_BLOCKER[blocker.code] ?? 'accounts',
  detail: messageAt(`creationCanvas.node.socialBlocker.${blocker.code}`, {
    account: blocker.account ?? '', network: blocker.network ?? '', fields: blocker.fields ?? '',
  }),
});

function postedCheck({ posts }: Live): AnatomyCheck {
  const failed = posts.filter((post) => post.status === 'failed').length;
  if (failed) return check('posted', 'fail', { partId: 'accounts', detail: message('detail.posts_failed', { count: failed }) });
  // Posts still waiting have neither gone out nor failed.
  return check('posted', stateOf((posts.length > 0 && posts.every((post) => post.status === 'published')) || undefined), { partId: 'accounts' });
}

export const socialCampaignAnatomy: ObjectAnatomy<'socialCampaign'> = {
  parts({ object, board, readings }) {
    const posts = readings?.live?.posts ?? [];
    return [
      partOfFields(object, 'copy', 'text', ['body', 'content']),
      partOfFields(object, 'media', 'media', ['mediaUrls']),
      partOfFields(object, 'link', 'link', ['linkUrl']),
      partOfFields(object, 'schedule', 'date', ['scheduledAt']),
      partOfFields(object, 'accounts', 'people', ['targets', 'posts'], posts.length
        ? { filled: true, detail: message('value.items', { count: posts.length }), children: posts.map(postPart) }
        : {}),
      ...connectedPart(object, board),
    ];
  },

  flow({ readings }) {
    const posts = readings?.live?.posts ?? [];
    return boundedFlow([
      { id: 'campaign', label: message('part.copy'), kind: 'participant', partId: 'copy' },
      ...posts.map((post, index) => ({
        id: `post:${post.id}`, label: accountOf(post), kind: 'participant', partId: index < MAX_CHILDREN ? `post:${post.id}` : 'accounts',
      })),
    ], posts.map((post) => hop('campaign', `post:${post.id}`, 'publish',
      // One post either went out or did not. Until it did, nothing was counted.
      post.status === 'published' ? { state: 'measured', count: 1 } : NOT_MEASURED, statusText(post))));
  },

  checks({ readings }) {
    const live = readings?.live;
    if (!live) return [check('can_publish', 'unknown', { partId: 'copy' }), check('posted', 'unknown', { partId: 'accounts' })];
    return [
      ...(live.blockers.length ? live.blockers.map(blockerCheck) : [check('can_publish', 'pass', { partId: 'copy' })]),
      postedCheck(live),
    ];
  },
};
