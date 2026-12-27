/**
 * The first-run welcome card (design prototype `#first`): what a review is, what it will answer, the two choices that matter (the git history, how to keep it current)
 * and the one button that starts it. While the first review runs it becomes its progress: a bar, the phase list and Stop. Presentational: `FirstReview.tsx` decides
 * when it shows and what the buttons do.
 */

import { useEffect, useRef, useState } from 'react';
import type { KnowledgeGraphLabels } from '../labels';
import { fillTemplate } from '../labels';
import { cssVar } from '../scene/themeColors';
import { primaryButton, quietButton } from '../styles';
import type { ReviewKeep } from '../types';
import { Bar } from './drawers/ui';
import { FIRST_PHASES } from './firstReviewModel';
import { counted } from './plural';
import { ReviewKeepStatus } from './run/ReviewKeepStatus';
import type { ReviewSchedule } from './run/useReviewSchedule';
import { TYPE } from './ui/type';

/** The prototype's three questions, in order: the live view's first primary questions (`surface/questions.ts`), each with a line of what it shows. */
const WILL = ['where', 'wrong', 'untested'] as const;
const WILL_KEY = { where: 'willWhere', wrong: 'willWrong', untested: 'willUntested' } as const;
const KEEPS: readonly ReviewKeep[] = ['commit', 'night', 'ask'];
const KEEP_KEY = { commit: 'keepCommit', night: 'keepNight', ask: 'keepAsk' } as const;

export interface FirstReviewCardProps {
    labels: KnowledgeGraphLabels;
    /** The project's name. */
    name: string;
    /** Files the plan counted, when one has landed. */
    files?: number | undefined;
    /** The first review is under way: the card shows its progress. */
    running: boolean;
    /** 0 to 1 while files are read; absent before. */
    frac?: number | undefined;
    counting?: string | undefined;
    /** Index in `FIRST_PHASES` of the phase in hand; -1 before any. */
    phase: number;
    /** An earlier review exists: the card can be put away (a close button, Escape, "Open the last review"). */
    hasEarlier: boolean;
    /** The container is a phone: the card pads to 16px. */
    narrow: boolean;
    /** The host's "keep it current" choice; absent ⇒ the host keeps none and the select is not shown. */
    schedule?: ReviewSchedule | undefined;
    onStart(history: boolean): void;
    onStop(): void;
    onOpenLast(): void;
}

export function FirstReviewCard({ labels, name, files, running, frac, counting, phase, hasEarlier, narrow, schedule, onStart, onStop, onOpenLast }: FirstReviewCardProps) {
    const t = labels.surface.run.firstReview;
    const [history, setHistory] = useState(true);
    const card = useRef<HTMLDivElement>(null);
    useEffect(() => { card.current?.focus(); }, [running]);
    const pct = frac === undefined ? undefined : Math.round(Math.min(1, frac) * 100);
    const keep = schedule?.state.status === 'ready' ? schedule.state.keep : undefined;
    const noRepository = schedule?.state.status === 'ready' && (schedule.state.noRepository || schedule.state.blocked === 'no-repository');
    return (
        <section
            data-testid="kg-first-review"
            onKeyDown={(e) => { if (e.key === 'Escape' && hasEarlier && !running) { e.stopPropagation(); onOpenLast(); } }}
            style={{ position: 'absolute', inset: 0, zIndex: 8, overflow: 'auto', display: 'grid', placeItems: 'start center', padding: narrow ? '16px 10px' : '48px 16px', boxSizing: 'border-box', background: `color-mix(in srgb, ${cssVar('bg')} 92%, transparent)` }}
        >
            <div
                ref={card} tabIndex={-1} role={running ? 'status' : 'dialog'} aria-label={t.label}
                style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 16, width: 'min(620px, 100%)', boxSizing: 'border-box', padding: narrow ? 16 : 24, border: `1px solid ${cssVar('border')}`, borderRadius: 8, background: cssVar('panel'), color: cssVar('text'), outline: 'none' }}
            >
                {hasEarlier && !running && (
                    <button type="button" aria-label={t.close} title={t.close} onClick={onOpenLast} style={{ ...quietButton, position: 'absolute', top: 8, insetInlineEnd: 8, minWidth: 24, minHeight: 24, padding: 0, border: 0 }}>×</button>
                )}
                {running ? (
                    <>
                        <h2 style={{ ...TYPE.title, fontSize: 20, margin: 0 }}>{fillTemplate(t.reviewing, { name })}</h2>
                        {counting && <p style={{ ...TYPE.meta, margin: 0 }}>{counting}</p>}
                        {pct === undefined ? <Bar frac={0} label={t.progress} indeterminate /> : <div role="progressbar" aria-label={t.progress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ height: 6, borderRadius: 999, background: cssVar('border'), overflow: 'hidden' }}>
                            <div data-testid="kg-first-bar" style={{ width: `${pct}%`, height: '100%', background: cssVar('accent') }} />
                        </div>}
                        <ol data-testid="kg-first-phases" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                            {FIRST_PHASES.map((p, i) => (
                                <li key={p} aria-current={i === phase ? 'step' : undefined} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 24, ...TYPE.body, color: i > phase ? cssVar('muted') : cssVar('text'), fontWeight: i === phase ? 700 : 400 }}>
                                    <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, flex: 'none', background: i < phase ? cssVar('agrees') : i === phase ? cssVar('accent') : cssVar('border') }} />
                                    {labels.phases[p]}
                                </li>
                            ))}
                        </ol>
                        <p style={{ ...TYPE.bodyMuted, margin: 0 }}>{t.reviewingNote}</p>
                        <div><button type="button" style={{ ...quietButton, border: `1px solid ${cssVar('border')}` }} onClick={onStop}>{t.stop}</button></div>
                    </>
                ) : (
                    <>
                        <h2 style={{ ...TYPE.title, fontSize: 20, margin: 0, paddingInlineEnd: hasEarlier ? 36 : 0 }}>{t.title}</h2>
                        <p style={{ ...TYPE.bodyMuted, fontSize: 13, margin: 0 }}>{t.body}</p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 12px', padding: '10px 12px', border: `1px solid ${cssVar('border')}`, borderRadius: 6, background: cssVar('bg'), ...TYPE.bodyMuted }}>
                            <b data-testid="kg-first-name" style={{ color: cssVar('text'), overflowWrap: 'anywhere' }}>{name}</b>
                            <span>{files !== undefined ? fillTemplate(t.projectFiles, { files: counted(labels, 'file', files) }) : t.projectFilesNone}</span>
                        </div>
                        <h3 style={TYPE.sectionHeading}>{t.willTitle}</h3>
                        <ol data-testid="kg-first-will" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
                            {WILL.map((q, i) => (
                                <li key={q} style={{ display: 'grid', gridTemplateColumns: '22px minmax(0, 1fr)', gap: '0 10px', alignItems: 'center' }}>
                                    <span aria-hidden="true" style={{ gridRow: '1 / 3', display: 'grid', placeItems: 'center', width: 22, height: 22, border: `1px solid ${cssVar('border')}`, borderRadius: '50%', ...TYPE.meta }}>{i + 1}</span>
                                    <b style={{ ...TYPE.subtitle, fontSize: 13 }}>{labels.surface.questions[q]}</b>
                                    <span style={TYPE.bodyMuted}>{t[WILL_KEY[q]]}</span>
                                </li>
                            ))}
                        </ol>
                        <div style={{ display: 'grid', gap: 8, ...TYPE.body }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 24 }}>
                                <input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} style={{ width: 16, height: 16, flex: 'none', accentColor: cssVar('accent') }} />
                                {t.history}
                            </label>
                            {schedule && (
                                <label style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, minHeight: 24 }}>
                                    {t.keepLabel}
                                    <select
                                        value={keep ?? 'ask'} disabled={keep === undefined} onChange={(e) => schedule.choose(e.target.value as ReviewKeep)}
                                        style={{ minHeight: 24, maxWidth: '100%', border: `1px solid ${cssVar('border')}`, borderRadius: 6, background: cssVar('bg'), color: cssVar('text'), font: 'inherit' }}
                                    >
                                        {KEEPS.map((k) => <option key={k} value={k} disabled={k === 'commit' && noRepository}>{t[KEEP_KEY[k]]}</option>)}
                                    </select>
                                </label>
                            )}
                            {schedule?.state.status === 'ready' && <ReviewKeepStatus labels={labels} facts={schedule.state} only="blocked" testId="kg-first-keep-status" />}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                            <button type="button" data-testid="kg-first-go" style={primaryButton} onClick={() => onStart(history)}>{t.go}</button>
                            {hasEarlier && <button type="button" style={quietButton} onClick={onOpenLast}>{t.openLast}</button>}
                        </div>
                    </>
                )}
            </div>
        </section>
    );
}
