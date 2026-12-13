import { describe, expect, it } from 'vitest';
import { hasEditIntent, inheritsChatIntent } from './runEffect';
import type { BrainMessage } from './types';

const msg = (role: BrainMessage['role'], content: string): BrainMessage => ({ id: Math.random(), role, content } as BrainMessage);

/**
 * A bare "ok" is a continuation of the chat's earlier ask only when the assistant turn above it OFFERED or PROMISED work
 * (`promisesUnfinishedWork`, the one rule `resolveContinuation` reads); after an answer it is an acknowledgement.
 */
describe('hasEditIntent and a bare affirmation', () => {
  it('regression: question -> answer -> "ok" is not an edit (nothing was offered)', () => {
    expect(hasEditIntent([msg('user', 'Where is the scrolling box defined?'), msg('assistant', 'In ChatScroller.tsx.'), msg('user', 'ok')])).toBe(false);
  });

  it('regression: proposal -> "ok" is a continuation of the real ask', () => {
    expect(hasEditIntent([msg('assistant', 'The fix is a one-line change to ChatScroller.tsx. Say the word and I will apply it.'), msg('user', 'ok')])).toBe(true);
  });

  it('regression: "ok, now build a login page" is a new change request', () => {
    expect(hasEditIntent([msg('assistant', 'In ChatScroller.tsx.'), msg('user', 'ok, now build a login page')])).toBe(true);
  });
});

describe('inheritsChatIntent', () => {
  const chat = [
    msg('user', 'reduce the height of the scrolling box'),
    msg('assistant', 'Here is the plan. Say the word and I will apply it.'),
    msg('user', 'ok'),
    msg('assistant', 'Done.'),
    msg('user', 'Where is the box defined?'),
    msg('assistant', 'In ChatScroller.tsx.'),
    msg('user', 'okay'),
  ];

  it('regression: a bare affirmation inherits the chat intent only after an offer of work', () => {
    expect(inheritsChatIntent('ok', chat)).toBe(true);
    expect(inheritsChatIntent('okay', chat)).toBe(false);
  });

  it('an imperative continuation inherits it without an offer; a fresh request inherits nothing', () => {
    expect(inheritsChatIntent('go ahead', chat)).toBe(true);
    expect(inheritsChatIntent('build a login page', chat)).toBe(false);
  });
});

describe('one context rule: first message, repeated "ok"s, run slices', () => {
  it('regression: a first message with no reply above it is UNKNOWN - a bare "ok" reads as before (a continuation), not as an acknowledgement', () => {
    expect(hasEditIntent([msg('user', 'ok')])).toBe(true);
  });

  it('regression: two identical "ok"s in one chat are judged each on its OWN reply above', () => {
    const chat = [
      msg('user', 'reduce the height of the scrolling box'),
      msg('assistant', 'Here is the plan. Say the word and I will apply it.'),
      msg('user', 'ok'),
      msg('assistant', 'Done.'),
      msg('user', 'Where is the box defined?'),
      msg('assistant', 'In ChatScroller.tsx.'),
      msg('user', 'ok'),
    ];
    // The first "ok" (index 2) follows an offer; the second (index 6) follows an answer.
    expect(inheritsChatIntent('ok', chat, 2)).toBe(true);
    expect(inheritsChatIntent('ok', chat, 6)).toBe(false);
    // Without the index the LATEST "ok" is the run in hand.
    expect(inheritsChatIntent('ok', chat)).toBe(false);
  });

  it('regression: a slice message not found in the chat by identity has UNKNOWN context, never a look-alike\'s', () => {
    const chat = [msg('user', 'Where is the box?'), msg('assistant', 'In ChatScroller.tsx.'), msg('user', 'ok')];
    // A copy (not the chat's own object) of the "ok" after an answer: unknown context reads as the continuation it looks like.
    expect(hasEditIntent([msg('user', 'ok')], chat)).toBe(true);
    // A starter not located in the chat (at = -1) is unknown too, not the latest identical "ok" (which follows an answer).
    expect(inheritsChatIntent('ok', chat, -1)).toBe(true);
  });

  it('regression: a starter text-search that finds nothing is unknown too, consistent with at < 0 (inherits)', () => {
    const chat = [msg('user', 'Where is the box?'), msg('assistant', 'In ChatScroller.tsx.'), msg('user', 'something else')];
    expect(inheritsChatIntent('ok', chat)).toBe(true);
    expect(inheritsChatIntent('ok', chat, -1)).toBe(true);
  });

  it('regression: a run slice that starts at an "ok" after an answer asks for no change (the reply above the slice still counts)', () => {
    const chat = [msg('user', 'Where is the box?'), msg('assistant', 'In ChatScroller.tsx.'), msg('user', 'ok')];
    expect(hasEditIntent(chat.slice(2), chat)).toBe(false);
  });
});
