import { describe, expect, it, vi } from 'vitest';
import type { ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { createBoardFrontierReporter, type BoardFrontierPorts } from './boardFrontierReport';

const idea: ReadinessNode = { id: 'idea-1', data: { kind: 'idea', title: 'Dog walking for towers', stage: 'captured' } };
const app: ReadinessNode = { id: 'build-1', data: { kind: 'build', title: 'Local app', localAppKey: 'key-1', modality: 'designer' } };

function ports(overrides: Partial<BoardFrontierPorts> = {}) {
  // `post` is always a spy (an override is wrapped), so every test can read its calls.
  const post = vi.fn<BoardFrontierPorts['post']>(overrides.post ?? (async () => ({})));
  return {
    isOnline: vi.fn(() => true),
    report: vi.fn(),
    ...overrides,
    post,
  };
}

const flush = () => new Promise((done) => setTimeout(done, 0));
const editor = () => true;

describe('boardFrontierReporter', () => {
  it('regression: sends the stage the board\'s objects give, once, and again only when it moves', async () => {
    const p = ports();
    const reporter = createBoardFrontierReporter(p);
    reporter.report('b1', [idea], editor);
    reporter.report('b1', [idea], editor);
    reporter.report('b1', [idea, app], editor);
    await flush();
    expect(p.post.mock.calls).toEqual([['b1', 'make'], ['b1', 'run']]);
  });

  it('regression: a viewer never posts', async () => {
    const p = ports();
    const reporter = createBoardFrontierReporter(p);
    reporter.report('b1', [idea, app], () => false);
    await flush();
    expect(p.post).not.toHaveBeenCalled();
  });

  it('regression: the role is read at send time — a person demoted since the board opened does not post', async () => {
    const p = ports();
    const reporter = createBoardFrontierReporter(p);
    let canEdit = true;
    reporter.report('b1', [idea], () => canEdit);
    canEdit = false;
    reporter.report('b1', [idea, app], () => canEdit);
    await flush();
    expect(p.post.mock.calls).toEqual([['b1', 'make']]);
  });

  it('regression: offline skips the post and reports nothing; the next report online sends it', async () => {
    const online = { value: false };
    const p = ports({ isOnline: () => online.value });
    const reporter = createBoardFrontierReporter(p);
    reporter.report('b1', [idea, app], editor);
    await flush();
    expect(p.post).not.toHaveBeenCalled();
    expect(p.report).not.toHaveBeenCalled();
    online.value = true;
    reporter.report('b1', [idea, app], editor);
    await flush();
    expect(p.post.mock.calls).toEqual([['b1', 'run']]);
  });

  it('regression: a failure is reported once and never retried in a loop', async () => {
    const p = ports({ post: vi.fn(async () => { throw new Error('503'); }) });
    const reporter = createBoardFrontierReporter(p);
    reporter.report('b1', [idea, app], editor);
    reporter.report('b1', [idea, app], editor);
    await flush();
    reporter.report('b1', [idea], editor);
    await flush();
    expect(p.post).toHaveBeenCalledTimes(2);
    expect(p.report).toHaveBeenCalledTimes(1);
    expect(p.report).toHaveBeenCalledWith('boardFrontier.report', expect.any(Error));
  });

  it('regression: reopening a board heals it — the stage is sent again even when unchanged', async () => {
    const p = ports();
    const reporter = createBoardFrontierReporter(p);
    reporter.report('b1', [idea, app], editor);
    reporter.forget('b1');
    reporter.report('b1', [idea, app], editor);
    await flush();
    expect(p.post.mock.calls).toEqual([['b1', 'run'], ['b1', 'run']]);
  });
});
