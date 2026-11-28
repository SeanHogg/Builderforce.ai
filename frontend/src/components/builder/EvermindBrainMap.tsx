/** Region and training readouts around the shared Evermind brain scene. */

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type {
  ProjectEvermindContributions,
  ProjectEvermindTrainingPoint,
  ProjectEvermindEvalPoint,
} from '@/lib/projectEvermindApi';
import {
  EVERMIND_REGION_KEYS, REGION_HUE_VAR, recentForRegion,
  type EvermindRegionGroup, type EvermindRegionKey,
} from '@/lib/evermindRegions';
import { buildSparkline } from '@/lib/sparkline';
import { useEvermindValidation } from './EvermindValidationContext';
import { useFormat } from "@/i18n/useFormat";
import { StatTile } from '@/components/ui/StatTile';
import { EvermindBrainViewport } from '@/components/evermind/EvermindBrainViewport';
import { useEvermindRegionNames } from '@/components/evermind/useEvermindRegionNames';

const REGION_GROUP: Record<EvermindRegionKey, EvermindRegionGroup> = {
  neocortex: 'memory',
  hippocampus: 'memory',
  amygdala: 'limbic',
  hypothalamus: 'limbic',
  thalamus: 'limbic',
  basalGanglia: 'limbic',
  personality: 'trait',
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100);

interface RegionCaption {
  key: EvermindRegionKey;
  caption: string;
}

export interface EvermindBrainMapProps {
  data: ProjectEvermindContributions | null;
  loaded: boolean;
  error: boolean;
  onReload: () => void;
  /** The region the Learnings panel is filtered to — highlighted, others dimmed. */
  selectedRegion: EvermindRegionKey | null;
  /** Click a region to filter learnings to it (clicking the selected one clears). */
  onSelectRegion: (key: EvermindRegionKey | null) => void;
}

export function EvermindBrainMap({
  data, loaded, error, onReload, selectedRegion, onSelectRegion,
}: EvermindBrainMapProps) {
  const t = useTranslations('evermindBrain');
  const names = useEvermindRegionNames();
  // Validate recall highlight: which learned memories would answer the task. When
  // active, matched knowledge nodes light up and the rest dim, so the map answers
  // "which memory is used to respond" at a glance.
  const { highlight, matchIds, primaryId } = useEvermindValidation();
  const recallActive = highlight != null;

  const seeded = !!data?.seeded;
  const learning = seeded && data?.mode === 'connected';

  const captions = useMemo<Record<EvermindRegionKey, string>>(() => {
    const recent = data?.recent ?? [];
    const fitted = recentForRegion(recent, 'neocortex').length;
    const texts = recentForRegion(recent, 'hippocampus').length;
    const pending = data?.pending ?? 0;
    const affect = data?.affect;
    const st = affect?.state;
    return {
      neocortex: fitted > 0 ? t('neocortexCaption', { count: fitted }) : t('neocortexRole'),
      hippocampus: pending > 0 ? t('consolidating', { count: pending })
        : texts > 0 ? t('hippocampusCaption', { count: texts }) : t('hippocampusRole'),
      personality: seeded ? t('personalityCaption', { version: data?.version ?? 0 }) : t('regionDormant'),
      amygdala: seeded && st ? t('amygdalaLive', { valence: r2(st.valence), arousal: r2(st.arousal) }) : t('amygdalaRole'),
      hypothalamus: seeded && st ? t('hypothalamusLive', { curiosity: r2(st.driveCuriosity), effort: r2(st.driveEffort) }) : t('hypothalamusRole'),
      thalamus: seeded && affect ? t('thalamusLive', { attention: pct(affect.attentionGain) }) : t('thalamusRole'),
      basalGanglia: seeded && affect ? t('basalGangliaLive', { explore: pct(affect.exploreBias) }) : t('basalGangliaRole'),
    };
  }, [data, seeded, t]);
  const selectRegion = (key: EvermindRegionKey) => onSelectRegion(selectedRegion === key ? null : key);

  const status = !seeded ? t('statusDormant') : learning ? t('statusLearning') : t('statusFrozen');
  const statusTone: 'live' | 'frozen' | 'dormant' = !seeded ? 'dormant' : learning ? 'live' : 'frozen';

  return (
    <div className="ev-brainmap" style={rootStyle}>
      <style>{BRAINMAP_CSS}</style>

      <header style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
        <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.05rem' }}>{t('title')}</h2>
        <span className={`ev-status ev-status-${statusTone}`}><span className="ev-status-dot" aria-hidden />{status}</span>
        <p style={{ margin: 0, flexBasis: '100%', color: 'var(--text-muted)', fontSize: '0.8rem', lineHeight: 1.5 }}>{t('subtitle')}</p>
      </header>

      <div style={statStripStyle}>
        <StatTile label={t('statVersion')} value={loaded ? `v${data?.version ?? 0}` : '…'} badge={<RegressionBadge evalPoint={data?.eval ?? null} />} />
        <StatTile label={t('statLearned')} value={loaded ? String(data?.contributions ?? 0) : '…'} />
        <StatTile label={t('statQueued')} value={loaded ? String(data?.pending ?? 0) : '…'} />
      </div>

      {/* Real training telemetry behind each neocortex update — loss + how far the
          weights actually moved, per version, so teaching reads as the training it is. */}
      <TrainingReadout training={data?.training ?? []} />

      {!loaded || error ? (
        <div style={{ position: 'relative', flex: '1 1 300px', minHeight: 260 }}>
          {!loaded ? <Centered>{t('loading')}</Centered> : (
            <Centered tone="error">
              {t('error')} <button type="button" onClick={onReload} className="ev-retry">{t('retry')}</button>
            </Centered>
          )}
        </div>
      ) : (
        <EvermindBrainViewport
          label={t('title')}
          data={data}
          names={names}
          inspection={{
            selectedRegion,
            onSelectRegion: selectRegion,
            recall: recallActive ? { matchIds, primaryId } : null,
          }}
        />
      )}

      {/* Tiered legend — teaches the architecture (and clicks filter, like the map). */}
      <div style={legendStyle}>
        {(['memory', 'limbic', 'trait'] as const).map((group) => (
          <LegendTier
            key={group}
            heading={t(group === 'memory' ? 'tierMemory' : group === 'limbic' ? 'tierLimbic' : 'tierPersonality')}
            regions={EVERMIND_REGION_KEYS.filter((key) => REGION_GROUP[key] === group).map((key) => ({ key, caption: captions[key] }))}
            labelOf={(key) => names[key]} descOf={(k) => t(`${k}Desc`)}
            selectedRegion={selectedRegion}
            onSelect={selectRegion}
          />
        ))}
      </div>

      {!seeded && loaded && !error && (
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.78rem', fontStyle: 'italic' }}>{t('dormantHint')}</p>
      )}
    </div>
  );
}

function LegendTier({
  heading, regions, labelOf, descOf, selectedRegion, onSelect,
}: {
  heading: string; regions: RegionCaption[];
  labelOf: (k: EvermindRegionKey) => string; descOf: (k: EvermindRegionKey) => string;
  selectedRegion: EvermindRegionKey | null; onSelect: (k: EvermindRegionKey) => void;
}) {
  return (
    <div className="ev-legend-tier">
      <div className="ev-legend-heading">{heading}</div>
      <div className="ev-legend-rows">
        {regions.map((rs) => (
          <button
            type="button" key={rs.key}
            className={`ev-legend-item${selectedRegion === rs.key ? ' ev-legend-item-on' : ''}`}
            title={descOf(rs.key)} aria-pressed={selectedRegion === rs.key}
            onClick={() => onSelect(rs.key)}
          >
            <span className="ev-legend-swatch" style={{ background: `var(${REGION_HUE_VAR[rs.key]})` }} aria-hidden />
            <span className="ev-legend-name">{labelOf(rs.key)}</span>
            <span className="ev-legend-cap">{rs.caption}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The automatic pre/post regression chip on the version stat: ▲ when the merge that
 * produced this version LOWERED held-out loss on the project's prior taught examples
 * (improved / retained), ▼ when it raised it (regressed), ≈ when flat. Renders nothing
 * until a merge had a held-out set to score. `delta = baseLoss - newLoss`.
 */
function RegressionBadge({ evalPoint }: { evalPoint: ProjectEvermindEvalPoint | null }) {
  const t = useTranslations('evermindBrain');
  if (!evalPoint || !(evalPoint.baseLoss > 0)) return null;
  const frac = evalPoint.delta / evalPoint.baseLoss; // positive ⇒ lower loss; negative ⇒ higher
  const pct = Math.abs(frac) * 100;
  const tone: 'up' | 'down' | 'flat' = pct < 0.5 ? 'flat' : frac > 0 ? 'up' : 'down';
  const arrow = tone === 'up' ? '▲' : tone === 'down' ? '▼' : '≈';
  const color = tone === 'up' ? 'var(--success)' : tone === 'down' ? 'var(--error)' : 'var(--text-muted)';
  const label = tone === 'flat' ? t('regFlat') : t('regDelta', { pct: pct.toFixed(1) });
  const title = t('regTooltip', {
    version: evalPoint.version,
    base: evalPoint.baseLoss.toFixed(3),
    next: evalPoint.newLoss.toFixed(3),
    size: evalPoint.evalSize,
  });
  return (
    <span
      title={title}
      aria-label={title}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.66rem', fontWeight: 700,
        color, border: `1px solid ${color}`, borderRadius: 'var(--radius-full)', padding: '0px 6px',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <span aria-hidden>{arrow}</span>{label}
    </span>
  );
}

/* ── Training readout ─────────────────────────────────────────────────────────
   The actual data behind "training the neocortex": per-version mean loss + how far
   the weights moved. Everything shown is measured by the coordinator at merge time
   (fit loss + base→merged L2), never fabricated. Renders only once real training
   points exist, so an un-taught project isn't cluttered with empty gauges. */

const fmtLoss = (n: number) => n.toFixed(3);
/** Compact magnitude for the L2 weight movement (kept readable across scales). */
const fmtNorm = (n: number) => (n === 0 ? '0' : n >= 0.01 ? n.toFixed(3) : n.toExponential(1));

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="ev-train-stat">
      <span className="ev-train-stat-label">{label}</span>
      <span className="ev-train-stat-value">{value}</span>
    </div>
  );
}

function TrainingReadout({ training }: { training: ProjectEvermindTrainingPoint[] }) {
  const fmt = useFormat();
  const t = useTranslations('evermindBrain');
  const view = useMemo(() => {
    if (training.length === 0) return null;
    const latest = training[0]!;
    // Loss is only measured on text-path adaptations; a pure delta-merge records 0.
    // Surface the most recent MEASURED loss so the stat is never a misleading 0.
    const latestLoss = training.find((p) => p.loss > 0)?.loss ?? null;
    // Sparkline over chronological measured losses (payload is newest-first).
    const measured = [...training].reverse().filter((p) => p.loss > 0);
    return { latest, latestLoss, spark: buildSparkline(measured.map((p) => p.loss)), measured };
  }, [training]);

  if (!view) return null;
  const { latest, latestLoss, spark, measured } = view;

  return (
    <div className="ev-training">
      <div className="ev-training-head">
        <span className="ev-training-title">{t('trainTitle')}</span>
        <span className="ev-training-sub">{t('trainLatest', { version: latest.version })}</span>
      </div>
      <div className="ev-training-body">
        <div className="ev-training-stats">
          <MiniStat label={t('trainLoss')} value={latestLoss != null ? fmtLoss(latestLoss) : '—'} />
          <MiniStat label={t('trainMoved')} value={fmt.number(latest.moved)} />
          <MiniStat label={t('trainMagnitude')} value={fmtNorm(latest.deltaNorm)} />
        </div>
        {spark && (
          <svg className="ev-spark" viewBox={`0 0 ${spark.w} ${spark.h}`} preserveAspectRatio="none"
            role="img" aria-label={t('trainSparkAria', { count: measured.length })}>
            <polyline points={spark.points} fill="none" stroke="var(--ev-neocortex)" strokeWidth={1.5}
              strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            {spark.dots.map((d, i) => (
              <circle key={i} cx={d.x} cy={d.y} r={i === spark.dots.length - 1 ? 2.6 : 1.5} fill="var(--ev-neocortex)">
                <title>{t('trainPointTip', { version: measured[i]!.version, loss: fmtLoss(measured[i]!.loss), moved: measured[i]!.moved })}</title>
              </circle>
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}

function Centered({ children, tone }: { children: React.ReactNode; tone?: 'error' }) {
  return (
    <div style={{
      position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: 24, color: tone === 'error' ? 'var(--error)' : 'var(--text-muted)', fontSize: '0.85rem',
    }}>
      <span>{children}</span>
    </div>
  );
}

/* ── Styles ─────────────────────────────────────────────────────────────────── */

const rootStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 12, height: '100%', minHeight: 0,
  background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
  borderRadius: 'var(--radius-lg)', padding: '16px 18px', color: 'var(--text-primary)',
};
const statStripStyle: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, flexShrink: 0 };
const legendStyle: React.CSSProperties = {
  display: 'flex', flexWrap: 'wrap', gap: '10px 20px', flexShrink: 0,
  borderTop: '1px solid var(--border-subtle)', paddingTop: 10,
};

/* Region hues come from globals.css, declared once for both themes beside the
   rest of the categorical families. They used to be restated here, again in
   EvermindStudioCenter and a third time in the Canvas module — three copies of
   one identity list, only two of which had a light override. */
const BRAINMAP_CSS = `
.ev-status { display: inline-flex; align-items: center; gap: 6px; font-size: 0.72rem; font-weight: 700; padding: 3px 10px; border-radius: var(--radius-full); border: 1px solid var(--border-subtle); background: var(--bg-elevated); }
.ev-status-dot { width: 7px; height: 7px; border-radius: var(--radius-full); background: currentColor; }
.ev-status-live { color: var(--success-text); }
.ev-status-frozen, .ev-status-dormant { color: var(--text-muted); }
.ev-legend-tier { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ev-legend-heading { font-size: 0.6rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); }
.ev-legend-rows { display: flex; flex-direction: column; gap: 3px; }
.ev-legend-item { display: inline-flex; align-items: center; gap: 6px; font-size: 0.74rem; max-width: 320px; background: transparent; border: 1px solid transparent; border-radius: var(--radius-sm); padding: 2px 6px; margin: 0; cursor: pointer; text-align: left; color: inherit; font-family: inherit; }
.ev-legend-item:hover { background: var(--bg-elevated, rgba(148,163,184,0.12)); }
.ev-legend-item-on { border-color: var(--border-subtle, rgba(148,163,184,0.4)); background: var(--bg-elevated, rgba(148,163,184,0.14)); }
.ev-legend-swatch { width: 11px; height: 11px; border-radius: var(--radius-sm); flex-shrink: 0; }
.ev-legend-name { font-weight: 700; color: var(--text-primary); white-space: nowrap; }
.ev-legend-cap { color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ev-retry { background: transparent; color: inherit; border: 1px solid currentColor; border-radius: var(--radius-sm); padding: 1px 9px; font-size: 0.74rem; cursor: pointer; margin-left: 4px; }
.ev-brainmap .ev-training { flex-shrink: 0; display: flex; flex-direction: column; gap: 8px; background: var(--bg-elevated); border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); padding: 10px 12px; }
.ev-brainmap .ev-training-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.ev-brainmap .ev-training-title { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ev-neocortex); }
.ev-brainmap .ev-training-sub { font-size: 0.72rem; color: var(--text-muted); }
.ev-brainmap .ev-training-body { display: flex; align-items: center; justify-content: space-between; gap: 12px 20px; flex-wrap: wrap; }
.ev-brainmap .ev-training-stats { display: flex; gap: 18px; flex: 1 1 auto; min-width: 0; }
.ev-brainmap .ev-train-stat { display: flex; flex-direction: column; gap: 1px; }
.ev-brainmap .ev-train-stat-label { font-size: 0.58rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
.ev-brainmap .ev-train-stat-value { font-size: 0.95rem; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--text-primary); }
.ev-brainmap .ev-spark { width: 128px; height: 34px; flex-shrink: 0; overflow: visible; }
`;
