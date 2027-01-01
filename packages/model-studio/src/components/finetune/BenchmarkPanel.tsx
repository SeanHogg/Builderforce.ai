/**
 * BenchmarkPanel — benchmarking for the LLM Studio. Moved from `frontend/src/components` (UP-G006).
 *
 * Two modes:
 *  • "Train fresh" — trains a small EvermindLM on the supplied corpus and scores
 *    it on a held-out split, entirely on-device (no WebGPU, no network). The engine
 *    is the host's (`engines.benchmark`, MAINT-G042).
 *  • "Score a trained model" — scores the user's ACTUAL published `.evermind`
 *    model against held-out text on the server, tokenized with the model's own
 *    persisted tokenizer (so the score reflects the real artifact, not a
 *    throwaway). The heavy artifact stays server-side; the result is cached.
 *
 * Per the insights-everywhere standard it interprets the numbers against the
 * random baseline and nudges the next action (`BenchmarkScorecard`). Self-gating per
 * the DRY rule: the panel owns its own mode/input/loading/error/empty states.
 */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { PublishedEvermindModel } from '../../client';
import { BenchmarkScorecard, type Scorecard } from './BenchmarkScorecard';

interface BenchmarkPanelProps {
  /** Optional initial corpus (e.g. text pulled from a project dataset). */
  initialCorpus?: string;
  /** Without a workspace there is no published model to score: only the on-device benchmark is offered. */
  local?: boolean;
}

const SAMPLE_CORPUS =
  'BuilderForce orchestrates many agents through a planning loop. ' +
  'The memory layer stores facts as embeddings and recalls them on demand. ' +
  'Deployment runs on Cloudflare Workers and Durable Objects. ' +
  'Tools are gated by a capability registry. ' +
  'Agents recall facts and act on them before generating a response. ' +
  'The planning loop retrieves context, reasons over it, and then writes back what it learned.';

type Mode = 'train' | 'score';

const labelStyle: CSSProperties = { display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: 4 };
const inputStyle: CSSProperties = {
  background: 'var(--bg-deep)', color: 'var(--text-primary)',
  border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '8px 10px', fontSize: '0.8rem',
};

export function BenchmarkPanel({ initialCorpus, local }: BenchmarkPanelProps) {
  const { client, engines, errorText, ui } = useStudioHost();
  const t = useStudioT('benchmark');
  const [mode, setMode] = useState<Mode>('train');
  const [corpus, setCorpus] = useState((initialCorpus ?? '').trim() || SAMPLE_CORPUS);
  const [epochs, setEpochs] = useState(25);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Scorecard | null>(null);

  // Published models (lazy-loaded once, used by "score" mode).
  const [models, setModels] = useState<PublishedEvermindModel[] | null>(null);
  const [selectedSlug, setSelectedSlug] = useState('');

  useEffect(() => {
    if (mode !== 'score' || models !== null) return;
    let cancelled = false;
    void client.listEvermindModels()
      .then((list) => {
        if (cancelled) return;
        setModels(list);
        if (list.length > 0) setSelectedSlug((s) => s || list[0]!.slug);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // Reported, not skipped: the picker shows "no models" and the reason sits above it.
        setModels([]);
        setError(errorText(e) || t('error'));
      });
    return () => {
      cancelled = true;
    };
  }, [mode, models, client, errorText, t]);

  const run = useCallback(async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const scorecard = mode === 'score'
        ? await client.benchmarkPublishedModel(selectedSlug, corpus, 5)
        : ((await engines.benchmark(corpus, { epochs })) as Scorecard);
      setResult(scorecard);
    } catch (e) {
      setError(errorText(e) || t('error'));
    } finally {
      setRunning(false);
    }
  }, [mode, selectedSlug, corpus, epochs, client, engines, errorText, t]);

  const noModels = mode === 'score' && models !== null && models.length === 0;
  const runDisabled = running || corpus.trim().length === 0 || (mode === 'score' && (!selectedSlug || noModels));

  const switchMode = (next: Mode) => {
    setMode(next);
    setResult(null);
    setError(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {!local && <ui.SegmentedControl<Mode>
        options={[{ value: 'train', label: t('mode.train'), icon: 'brain' }, { value: 'score', label: t('mode.score'), icon: 'target' }]}
        value={mode}
        onChange={switchMode}
        ariaLabel={t('mode.train')}
      />}

      <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', lineHeight: 1.5, margin: 0 }}>
        {mode === 'score' ? t('subtitleScore') : t('subtitle')}
      </p>

      {mode === 'score' && (
        <div>
          <label htmlFor="evermind-model-picker" style={labelStyle}>{t('modelLabel')}</label>
          {noModels ? (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t('noModels')}</div>
          ) : (
            <ui.Select
              id="evermind-model-picker"
              value={selectedSlug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              disabled={models === null}
              style={{ ...inputStyle, width: '100%' }}
            >
              {models === null && <option>{t('running')}</option>}
              {models?.map((m) => <option key={m.slug} value={m.slug}>{m.name}</option>)}
            </ui.Select>
          )}
        </div>
      )}

      <div>
        <label htmlFor="evermind-corpus" style={labelStyle}>{mode === 'score' ? t('corpusLabelScore') : t('corpusLabel')}</label>
        <textarea
          id="evermind-corpus"
          value={corpus}
          onChange={(e) => setCorpus(e.target.value)}
          placeholder={t('corpusPlaceholder')}
          rows={5}
          spellCheck={false}
          style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', resize: 'vertical', fontFamily: 'var(--font-mono)', fontSize: '0.76rem', lineHeight: 1.5 }}
        />
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        {mode === 'train' && (
          <div>
            <label htmlFor="evermind-epochs" style={labelStyle}>{t('epochsLabel')}</label>
            <input
              id="evermind-epochs"
              type="number"
              min={5}
              max={100}
              value={epochs}
              onChange={(e) => setEpochs(Math.max(5, Math.min(100, parseInt(e.target.value, 10) || 25)))}
              style={{ ...inputStyle, width: 88, padding: '6px 10px' }}
            />
          </div>
        )}
        <ui.Button variant="primary" onClick={() => void run()} disabled={runDisabled} loading={running}>
          {running ? t('running') : mode === 'score' ? t('runScore') : t('run')}
        </ui.Button>
        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{mode === 'score' ? t('serverNote') : t('onDeviceNote')}</span>
      </div>

      {error && (
        <div role="alert" style={{ background: 'var(--bg-elevated)', borderLeft: '3px solid var(--error)', color: 'var(--error-text)', borderRadius: 'var(--radius-md)', padding: '8px 12px', fontSize: '0.78rem' }}>
          {error}
        </div>
      )}

      {!result && !error && !running && !noModels && <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t('emptyHint')}</div>}

      {result && <BenchmarkScorecard result={result} />}
    </div>
  );
}
