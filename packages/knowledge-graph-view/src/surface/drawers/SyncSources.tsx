/**
 * The Sync drawer's data-source rows: each source with its state and the one action that sets it up. An action goes to the
 * composer (the agent does the work), opens a drawer, or (traces) has the host run the project's tests with a recorder on
 * (`source.recordTraces`; while it runs, Stop ends it: `source.stopRecording`). A host that cannot do it shows "Not available here", never a dead button; the traces row of a
 * host that cannot record says where traces are recorded instead.
 */

import { useEffect, useRef, useState } from 'react';

import type { KnowledgeGraphLabels } from '../../labels';
import type { ThemeTone } from '../../scene/themeColors';
import { button, muted } from '../../styles';
import { TYPE } from '../ui/type';
import type { ComposeFn, KnowledgeGraphSource, SyncStatus } from '../../types';
import { sourceAction, sourceNote } from './syncDeltaModel';
import { Section, StateLabel, Unavailable } from './ui';

const SOURCE_TONE = { collected: 'agrees', estimated: 'cycle', absent: 'muted' } as const satisfies Record<string, ThemeTone>;

export function SyncSources({ sources, labels, source, rootId, onCompose, onOpenPanel }: {
    sources: SyncStatus['sources'];
    labels: KnowledgeGraphLabels;
    /** Records traces through `source.recordTraces(rootId)`; without either, the traces row has no button. */
    source?: KnowledgeGraphSource | undefined;
    rootId?: string | undefined;
    onCompose?: ComposeFn | undefined;
    onOpenPanel(id: string): void;
}) {
    const s = labels.surface, t = s.sync;
    const canRecord = !!source?.recordTraces && !!rootId;
    const canStop = !!source?.stopRecording;
    const [recordState, setRecordState] = useState<'idle' | 'calling' | 'refused' | 'stopFailed'>('idle');
    // What a call told is about ONE root's traces row: another root, or a row the host has refreshed, starts clean, and an answer
    // still on its way for the old one is dropped (`epoch`).
    const epoch = useRef(0);
    const traces = sources.find((src) => src.id === 'traces');
    const tracesKey = JSON.stringify([traces?.state, traces?.recording, traces?.runs, traces?.latest, traces?.unparsed, traces?.lastRecording]);
    useEffect(() => {
        epoch.current++;
        setRecordState('idle');
    }, [rootId, tracesKey]);
    // A started (or refused) recording is on the row the host refreshes; only a call that throws is told here.
    const call = (run: Promise<unknown>, failed: 'refused' | 'stopFailed') => {
        const mine = epoch.current;
        setRecordState('calling');
        run.then(() => { if (epoch.current === mine) setRecordState('idle'); }, () => { if (epoch.current === mine) setRecordState(failed); });
    };
    const startRecording = () => { if (source?.recordTraces && rootId) call(source.recordTraces(rootId), 'refused'); };
    const stopRecording = () => { if (source?.stopRecording && rootId) call(source.stopRecording(rootId), 'stopFailed'); };
    return (
        <Section title={t.sourcesTitle}>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                {sources.map((src) => {
                    const base = sourceAction(src, canRecord, canStop);
                    // A call that threw (the row never got a `lastRecording`) is a failed attempt too: the button says so.
                    const act = src.id === 'traces' && recordState === 'refused' && base.kind === 'record' && base.label === 'actionTurnOn' ? { ...base, label: 'actionTryAgain' as const } : base;
                    const told = src.id === 'traces' ? (recordState === 'refused' ? t.tracesFailedToStart : recordState === 'stopFailed' ? t.tracesStopFailed : undefined) : undefined;
                    const note = told ?? sourceNote(src, t, canRecord);
                    const can = act.kind === 'panel' || act.kind === 'record' || act.kind === 'stop' || (act.kind === 'compose' && !!onCompose);
                    return (
                        <li key={src.id} data-source={src.id} data-state={src.state} style={{ display: 'grid', gap: 2 }}>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                <strong style={{ flex: 1, minWidth: 100, ...TYPE.subtitle }}>{s.syncSources[src.id]}</strong>
                                <StateLabel tone={SOURCE_TONE[src.state]}>{s.sourceStates[src.state]}</StateLabel>
                                {act.kind !== 'none' && (can ? (
                                    <button
                                        type="button" data-action={act.label} style={{ ...button, minHeight: 32, padding: '0 10px' }}
                                        disabled={(act.kind === 'record' || act.kind === 'stop') && recordState === 'calling'}
                                        onClick={() => (act.kind === 'panel' ? onOpenPanel(act.panel) : act.kind === 'record' ? startRecording() : act.kind === 'stop' ? stopRecording() : onCompose?.(t[act.request], { send: true }))}
                                    >
                                        {t[act.label]}
                                    </button>
                                ) : <Unavailable labels={labels} testId="kg-source-unavailable" />)}
                            </div>
                            {note && <span style={muted}>{note}</span>}
                        </li>
                    );
                })}
            </ul>
        </Section>
    );
}
