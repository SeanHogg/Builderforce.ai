import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SHIP_POLICY } from '@builderforce/agent-tools/run-guards';
import type { ChatCompletionMessage } from '../streamChatCompletion';
import type { RunCell } from './runCell';
import { isChangeRequest, budgeted } from './changeRequest';
import { readRequest } from './requestReading';
import { leftChangeUnshipped } from '../selfReviewShip';

vi.mock('./runCells', () => ({ nowIso: () => '2026-01-01T00:00:00.000Z', pushTrace: () => undefined }));

const user = (content: string): ChatCompletionMessage => ({ role: 'user', content });
const bot = (content: string): ChatCompletionMessage => ({ role: 'assistant', content });
const OFFER = 'The fix is a one-line change to ChatScroller.tsx. Say the word and I will apply it.';
const ANSWER = 'It is defined in ChatScroller.tsx.';
const IDE_TOOLS = ['read_file', 'edit_file', 'run_command', 'git_status', 'git_commit', 'git_push', 'open_pull_request'];
const read = (convo: ChatCompletionMessage[]) => readRequest({} as RunCell, convo, 'agent');
const shipFacts = (requestContext: ReturnType<typeof read>['requestContext']) => ({
  codeChanged: true, toolNames: IDE_TOOLS, requestText: 'ok', requestContext, events: [], policy: DEFAULT_SHIP_POLICY,
});

describe('every run-side classifier reads the reply above the request', () => {
  it('regression: question -> answer -> "ok" is not change work in the change budget, the ship gate or the request reading', () => {
    const reading = read([user('Where is the box defined?'), bot(ANSWER), user('ok')]);
    expect(reading.requestContext).toEqual({ previousOffersWork: false });
    expect(isChangeRequest('agent', 'ok', reading.requestContext)).toBe(false);
    expect(budgeted({ metadata: { mode: 'agent' } as never, userRequest: 'ok', userRequestContext: reading.requestContext })).toBe(false);
    expect(leftChangeUnshipped(shipFacts(reading.requestContext))).toBe(false);
  });

  it('regression: proposal -> "ok" is change work in the change budget and the ship gate', () => {
    const reading = read([user('reduce the box height'), bot(OFFER), user('ok')]);
    expect(reading.requestContext).toEqual({ previousOffersWork: true });
    expect(isChangeRequest('agent', 'ok', reading.requestContext)).toBe(true);
    expect(budgeted({ metadata: { mode: 'agent' } as never, userRequest: 'ok', userRequestContext: reading.requestContext })).toBe(true);
    expect(leftChangeUnshipped(shipFacts(reading.requestContext))).toBe(true);
  });

  it('regression: no reply above the request (first message, or compacted away) is unknown - the old behaviour', () => {
    const reading = read([user('ok')]);
    expect(reading.requestContext).toEqual({});
    expect(isChangeRequest('agent', 'ok', reading.requestContext)).toBe(true);
  });
});
