import { describe, expect, it } from 'vitest';
import { noteWebFlowFacts, webFlowFactsOf, webViewerFactsPorts } from './webFlowFacts';

const facts = (tier: 'paid' | 'free' | 'signedOut', ids: string[] = [], local: string[] = []) => ({ tier, byoIds: new Set(ids), localModels: local });

describe('webFlowFacts', () => {
  it('regression: a session nobody noted facts for is SIGNED OUT with no own-account or device models (the safe reading)', async () => {
    const ports = webViewerFactsPorts('never-noted');
    expect(await ports.viewerTier.read()).toBe('signedOut');
    expect((await ports.byoIds.read()).size).toBe(0);
    expect(await ports.localModels.read()).toEqual([]);
  });

  it('regression: facts are PER SESSION - a second composer never overwrites the first (no last-writer-wins global)', async () => {
    noteWebFlowFacts('session-a', facts('paid', ['acct/a'], ['local/bfi/a']));
    noteWebFlowFacts('session-b', facts('free'));
    expect(await webViewerFactsPorts('session-a').viewerTier.read()).toBe('paid');
    expect([...(await webViewerFactsPorts('session-a').byoIds.read())]).toEqual(['acct/a']);
    expect(await webViewerFactsPorts('session-a').localModels.read()).toEqual(['local/bfi/a']);
    expect(await webViewerFactsPorts('session-b').viewerTier.read()).toBe('free');
  });

  it('regression: a turn that starts right after the composer noted its facts reads them SYNCHRONOUSLY (no stale signed-out)', () => {
    noteWebFlowFacts('session-sync', facts('paid'));
    expect(webFlowFactsOf('session-sync').tier).toBe('paid');
  });

  it('an identical re-note keeps the stored identity; a changed one replaces it', () => {
    noteWebFlowFacts('session-c', facts('paid', ['x']));
    const first = webFlowFactsOf('session-c');
    noteWebFlowFacts('session-c', facts('paid', ['x']));
    expect(webFlowFactsOf('session-c')).toBe(first);
    noteWebFlowFacts('session-c', facts('free', ['x']));
    expect(webFlowFactsOf('session-c').tier).toBe('free');
  });

  it('regression: the composer going away forgets ITS facts only, not a newer composer\'s under the same session', () => {
    const forgetOld = noteWebFlowFacts('session-d', facts('paid'));
    noteWebFlowFacts('session-d', facts('free'));
    forgetOld();
    expect(webFlowFactsOf('session-d').tier).toBe('free');
    const forgetNew = noteWebFlowFacts('session-d', facts('free'));
    forgetNew();
    expect(webFlowFactsOf('session-d').tier).toBe('signedOut');
  });
});
