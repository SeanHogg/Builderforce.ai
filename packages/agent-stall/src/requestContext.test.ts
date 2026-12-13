import { describe, expect, it } from 'vitest';
import { asksForChange } from './requestIntent.js';
import { delegatesExecutableWork } from './handoff.js';
import { asksPermissionForRequestedWork } from './permissionMenu.js';
import { requestContextAfter, requestContextAt, requestContextOfAsk } from './requestContext.js';

const turn = (role: string, content: string) => ({ role, content });
const OFFER = 'The fix is a one-line change to ChatScroller.tsx. Say the word and I will apply it.';
const ANSWER = 'It is defined in ChatScroller.tsx.';

describe('requestContextAfter', () => {
  it('reads the offer rule off the reply above', () => {
    expect(requestContextAfter(OFFER)).toEqual({ previousOffersWork: true });
    expect(requestContextAfter(ANSWER)).toEqual({ previousOffersWork: false });
  });

  it('regression: no reply text (first message, or the offer was compacted away) is UNKNOWN, not "no offer"', () => {
    expect(requestContextAfter(undefined)).toEqual({});
    expect(requestContextAfter('   ')).toEqual({});
    expect(asksForChange('ok', requestContextAfter(undefined))).toBe(true);
  });
});

describe('requestContextAt', () => {
  it('uses the nearest assistant turn WITH text, skipping a tool-call turn and tool rows', () => {
    const turns = [turn('assistant', OFFER), turn('assistant', ''), turn('tool', 'x'), turn('user', 'ok')];
    expect(requestContextAt(turns, 3)).toEqual({ previousOffersWork: true });
  });

  it('is unknown when no assistant turn stands above', () => {
    expect(requestContextAt([turn('user', 'ok')], 0)).toEqual({});
  });
});

describe('requestContextOfAsk', () => {
  it('regression: two identical "ok"s resolve to the LATEST one, not the first', () => {
    const turns = [turn('assistant', OFFER), turn('user', 'ok'), turn('assistant', ANSWER), turn('user', 'ok')];
    expect(requestContextOfAsk(turns, 'ok')).toEqual({ previousOffersWork: false });
  });

  it('is unknown when no user turn carries the ask', () => {
    expect(requestContextOfAsk([turn('user', 'something else')], 'ok')).toEqual({});
    expect(requestContextOfAsk([], '')).toEqual({});
  });
});

describe('stall gates read the same context', () => {
  const tools = ['read_file', 'edit_file', 'run_command'];

  it('regression: question -> answer -> "ok" asked for no change (handoff and permission-menu gates stay quiet)', () => {
    const requestContext = requestContextOfAsk([turn('user', 'Where is the box?'), turn('assistant', ANSWER), turn('user', 'ok')], 'ok');
    const handed = 'I applied the fix. Now run `pnpm type-check` and commit the change.';
    expect(delegatesExecutableWork(handed, { availableToolNames: tools, requestText: 'ok' })).toBe(true);
    expect(delegatesExecutableWork(handed, { availableToolNames: tools, requestText: 'ok', requestContext })).toBe(false);
    expect(asksPermissionForRequestedWork('Shall I go ahead and apply it? Let me know.', { availableToolNames: tools, requestText: 'ok', requestContext })).toBe(false);
  });

  it('regression: proposal -> "ok" is change work for the gates', () => {
    const requestContext = requestContextOfAsk([turn('assistant', OFFER), turn('user', 'ok')], 'ok');
    expect(asksForChange('ok', requestContext)).toBe(true);
  });
});
