import { describe, expect, it } from 'vitest';
import type { ArtifactFormat, EngineId, EvalSource } from '@builderforce/model-artifact';
import { decidePromotion, evalIsPromotable, evalSourceOf, evaluatePromotion, HELD_OUT_MIN_SAMPLES, noIncumbent } from './promotionGate';
import { FakeModelEvals } from './modelArtifactFakes.testUtil';

const N = HELD_OUT_MIN_SAMPLES + 5;
/** Scores alternating around `centre` so each arm has a real variance. */
const scores = (centre: number): number[] => Array.from({ length: N }, (_, i) => centre + (i % 2 === 0 ? 0.02 : -0.02));

type Entry = { artifactId: string; scored: boolean; rowScores?: number[]; source?: EvalSource; engine?: EngineId };

async function evalsWith(entries: Entry[], formats: Record<string, ArtifactFormat> = {}): Promise<FakeModelEvals> {
  const evals = new FakeModelEvals();
  for (const [id, format] of Object.entries(formats)) evals.formats.set(id, format);
  for (const e of entries) {
    await evals.insert({
      tenantId: 7, artifactId: e.artifactId, datasetId: 'ds-1', suite: 'held-out', engine: e.engine ?? 'evermind-cloud', source: e.source ?? 'server', scored: e.scored,
      rows: e.rowScores?.length ?? 0, metrics: e.scored ? { rougeL: 0.5, rowScores: e.rowScores ?? [] } : { rowScores: [] },
      artifactDigest: 'd', transcriptDigest: 't', traceId: null,
    });
  }
  return evals;
}

const input = (incumbentArtifactId: string | null) => ({ tenantId: 7, candidateArtifactId: 'cand', incumbentArtifactId, datasetId: 'ds-1' });

describe('evaluatePromotion over model_evals (OWN-G003)', () => {
  it('refuses a candidate with no scored eval on the dataset', async () => {
    expect((await evaluatePromotion({ evals: await evalsWith([]) }, input(null))).promote).toBe(false);
    expect((await evaluatePromotion({ evals: await evalsWith([{ artifactId: 'cand', scored: false }]) }, input(null))).promote).toBe(false);
  });

  it('passes a scored first registration (no incumbent)', async () => {
    const evals = await evalsWith([{ artifactId: 'cand', scored: true, rowScores: scores(0.6) }]);
    expect((await evaluatePromotion({ evals }, input(null))).promote).toBe(true);
  });

  it('refuses when the incumbent was never scored on the same dataset', async () => {
    const evals = await evalsWith([{ artifactId: 'cand', scored: true, rowScores: scores(0.6) }]);
    expect((await evaluatePromotion({ evals }, input('inc'))).promote).toBe(false);
  });

  it('promotes a significant held-out win and holds back a loss', async () => {
    const win = await evalsWith([{ artifactId: 'inc', scored: true, rowScores: scores(0.4) }, { artifactId: 'cand', scored: true, rowScores: scores(0.7) }]);
    expect((await evaluatePromotion({ evals: win }, input('inc'))).promote).toBe(true);
    const loss = await evalsWith([{ artifactId: 'inc', scored: true, rowScores: scores(0.7) }, { artifactId: 'cand', scored: true, rowScores: scores(0.4) }]);
    expect((await evaluatePromotion({ evals: loss }, input('inc'))).promote).toBe(false);
  });

  it('refuses a win on fewer held-out rows than the floor', async () => {
    const few = (c: number) => scores(c).slice(0, HELD_OUT_MIN_SAMPLES - 1);
    const evals = await evalsWith([{ artifactId: 'inc', scored: true, rowScores: few(0.4) }, { artifactId: 'cand', scored: true, rowScores: few(0.7) }]);
    expect((await evaluatePromotion({ evals }, input('inc'))).promote).toBe(false);
  });

  it('regression: a CLIENT eval never promotes a format the server can score (evermind)', async () => {
    const evals = await evalsWith([{ artifactId: 'cand', scored: true, rowScores: scores(0.9), source: 'client' }], { cand: 'evermind' });
    expect((await evaluatePromotion({ evals }, input(null))).promote).toBe(false);
  });

  it('regression: a client eval DOES count for a format only a client can score (gguf)', async () => {
    const evals = await evalsWith([{ artifactId: 'cand', scored: true, rowScores: scores(0.6), source: 'client', engine: 'bfi' }], { cand: 'gguf' });
    expect((await evaluatePromotion({ evals }, input(null))).promote).toBe(true);
  });

  it('regression: a client eval cannot out-vote the server eval of the same evermind artifact', async () => {
    const evals = await evalsWith([
      { artifactId: 'inc', scored: true, rowScores: scores(0.7) },
      { artifactId: 'cand', scored: true, rowScores: scores(0.4) },
      { artifactId: 'cand', scored: true, rowScores: scores(0.95), source: 'client' },
    ], { inc: 'evermind', cand: 'evermind' });
    expect((await evaluatePromotion({ evals }, input('inc'))).promote).toBe(false);
  });
});

describe('the promotable-eval rule (pure)', () => {
  it('evalSourceOf infers a pre-1426 row by its engine', () => {
    expect(evalSourceOf({ source: null, engine: 'evermind-cloud' })).toBe('server');
    expect(evalSourceOf({ source: null, engine: 'bfi' })).toBe('client');
    expect(evalSourceOf({ source: 'client', engine: 'evermind-cloud' })).toBe('client');
  });

  it('evalIsPromotable: server always; client only for client-only formats', () => {
    expect(evalIsPromotable({ source: 'server', engine: 'evermind-cloud' }, 'evermind')).toBe(true);
    expect(evalIsPromotable({ source: 'client', engine: 'evermind-cloud' }, 'evermind')).toBe(false);
    expect(evalIsPromotable({ source: 'client', engine: 'bfi' }, 'gguf')).toBe(true);
  });

  it('decidePromotion and noIncumbent match evaluatePromotion', () => {
    const scored = { scored: true, metrics: { rowScores: scores(0.6) } };
    const ids = { candidateArtifactId: 'cand', incumbentArtifactId: null };
    expect(decidePromotion(null, 'none', ids).promote).toBe(false);
    expect(decidePromotion(scored, 'none', ids).promote).toBe(true);
    expect(decidePromotion(scored, null, { candidateArtifactId: 'cand', incumbentArtifactId: 'inc' }).promote).toBe(false);
    expect(noIncumbent({ candidateArtifactId: 'a', incumbentArtifactId: null })).toBe(true);
    expect(noIncumbent({ candidateArtifactId: 'a', incumbentArtifactId: 'a' })).toBe(true);
    expect(noIncumbent({ candidateArtifactId: 'a', incumbentArtifactId: 'b' })).toBe(false);
  });
});
