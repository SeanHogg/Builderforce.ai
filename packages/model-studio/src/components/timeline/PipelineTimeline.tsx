/**
 * The pipeline performance timeline (docs/specs/own-model.md §4a): ONE Own Model journey, stage by
 * stage on a shared time axis, with every stage's metrics (and the ones it finished without), and
 * the same metrics against the previous artifact of the same lineage. The journey is the one the
 * caller names (`traceId`), else the one picked here from every journey an artifact or a training
 * job of the project carries.
 */
import { useEffect, useMemo, useState } from 'react';
import type { ModelArtifactView } from '../../client';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import { compareJourneys } from './journeyTimeline';
import { JourneyCompareTable } from './JourneyCompareTable';
import { durationText } from './metricLabels';
import { StageBars } from './StageBars';
import { useJourney, useJourneyChoices } from './useJourney';

export interface PipelineTimelineProps {
  /** The journey to show; null lets the person pick one. */
  traceId: string | null;
  /** The artifacts already loaded by the caller; read from the API when absent. */
  artifacts?: readonly ModelArtifactView[];
  /** Adds the project training jobs journeys to the picker. */
  projectId?: number | string;
}

const muted = { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' } as const;

function ErrorLine({ message }: { message: string }) {
  return (
    <div role="alert" style={{ borderLeft: '3px solid var(--error)', background: 'var(--bg-elevated)', color: 'var(--error-text)', padding: '8px 12px', borderRadius: 'var(--radius-md)', fontSize: '0.78rem' }}>
      {message}
    </div>
  );
}

export function PipelineTimeline({ traceId, artifacts: given, projectId }: PipelineTimelineProps) {
  const { ui, format } = useStudioHost();
  const t = useStudioT('modelStudio');
  const picker = useJourneyChoices(projectId, given);
  const [picked, setPicked] = useState<string | null>(traceId);

  useEffect(() => { setPicked(traceId); }, [traceId]);
  useEffect(() => {
    if (!picked && picker.choices.length > 0) setPicked(picker.choices[0]!.traceId);
  }, [picked, picker.choices]);

  const journey = useJourney(picked, picker.artifacts);
  const deltas = useMemo(
    () => (journey.current && journey.previous ? compareJourneys(journey.current, journey.previous) : null),
    [journey.current, journey.previous],
  );
  const choices = picked && !picker.choices.some((c) => c.traceId === picked)
    ? [{ traceId: picked, artifact: null, createdAt: '' }, ...picker.choices]
    : picker.choices;

  const choiceLabel = (c: (typeof choices)[number]) => {
    const when = c.createdAt ? format.dateTime(c.createdAt, { dateStyle: 'medium', timeStyle: 'short' }) : c.traceId;
    return c.artifact ? t('timeline.choiceArtifact', { format: c.artifact.format, when }) : t('timeline.choiceJourney', { when });
  };

  return (
    <section aria-labelledby="ms-timeline-title" style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 'clamp(12px, 3vw, 20px)', color: 'var(--text-primary)', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <h2 id="ms-timeline-title" style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>{t('timeline.title')}</h2>
          <p style={{ ...muted, marginTop: 4, lineHeight: 1.5 }}>{t('timeline.intro')}</p>
        </div>
        <div style={{ minWidth: 'min(100%, 260px)' }}>
          <ui.LabelField label={t('timeline.pickerLabel')}>
            <ui.Select
              value={picked ?? ''} onChange={(e) => setPicked(e.target.value || null)} disabled={choices.length === 0}
              aria-label={t('timeline.pickerLabel')} style={{ width: '100%' }}
            >
              {choices.length === 0 && <option value="">{picker.loading ? t('common.loading') : t('timeline.noJourneys')}</option>}
              {choices.map((c) => <option key={c.traceId} value={c.traceId}>{choiceLabel(c)}</option>)}
            </ui.Select>
          </ui.LabelField>
        </div>
      </div>

      {picker.error !== null && <ErrorLine message={picker.error || t('timeline.loadError')} />}
      {journey.error !== null && <ErrorLine message={journey.error || t('timeline.loadError')} />}
      {journey.loading && <p style={muted}>{t('common.loading')}</p>}
      {!journey.loading && !picked && !picker.loading && <p style={muted}>{t('timeline.empty')}</p>}

      {journey.current && !journey.loading && (
        <>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            <span>{t('timeline.total', { value: durationText(journey.current.totalMs, format, t) })}</span>
            {journey.current.failedStages.length > 0 && (
              <span style={{ color: 'var(--error-text)' }}>
                {t('timeline.failedStages', { stages: journey.current.failedStages.map((s) => t(`stage.${s}`)).join(', ') })}
              </span>
            )}
            {picked && <span style={{ fontFamily: 'var(--font-mono)', overflowWrap: 'anywhere' }}>{t('timeline.traceId', { id: picked })}</span>}
          </div>
          {journey.current.rows.every((row) => row.runs.length === 0)
            ? <p style={muted}>{t('timeline.noSpans')}</p>
            : <StageBars timeline={journey.current} />}
          {deltas
            ? <JourneyCompareTable deltas={deltas} />
            : <p style={muted}>{t('timeline.noPrevious')}</p>}
        </>
      )}
    </section>
  );
}
