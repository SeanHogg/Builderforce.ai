/**
 * The Changes sheet (design prototype `.chg`), a registry panel: where the files come from, whether an agent is still writing, one row per edited file grouped by
 * folder, and, when the graph was reviewed, the card that says "the answers were read before these edits" with the one button that updates the review.
 * It reads the port, the set and the review hand-off from `ChangesPanelContext` (a registry panel takes `PanelProps` only) and draws nothing outside a view that has a port.
 */

import { useContext, useMemo, useState } from 'react';
import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import { cssVar } from '../../scene/themeColors';
import { button, muted } from '../../styles';
import type { PanelProps } from '../registry';
import { TYPE } from '../ui/type';
import { changeRef, groupByFolder } from './changeModel';
import { filesText } from './changeText';
import { ChangeRow } from './ChangeRow';
import { ChangesPanelContext, type ChangesPanelData } from './changesContext';

const LIGHTS_TEXT: Record<ChangesPanelData['lights'], (t: KnowledgeGraphLabels['surface']['changes']) => string> = {
    lit: (t) => t.lightsEdits, comparing: (t) => t.lightsClosed, needStage: (t) => t.lightsNeedStage, stageFailed: (t) => t.lightsStageFailed,
};

export function ChangesPanel({ graph, labels, onShow }: PanelProps) {
    const data = useContext(ChangesPanelContext);
    const [openPath, setOpenPath] = useState<string | null>(null);
    const set = data?.set ?? null;
    const files = set?.files;
    const groups = useMemo(() => groupByFolder(files ?? []), [files]);
    const inGraph = useMemo(() => new Set<string>(graph.nodes.map((n) => n.ref)), [graph]);
    if (!data) return null;
    const t = labels.surface.changes;
    const cloud = set?.origin === 'cloudRuns';
    const count = files?.length ?? 0;
    const now = Date.now();
    return (
        <div data-testid="kg-changes-panel" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
            <p style={{ ...muted, margin: 0 }}>{cloud ? t.sourceCloud : t.sourceWorkingTree}</p>
            {count === 0 ? <p data-testid="kg-changes-empty" style={{ ...muted, margin: 0 }}>{t.empty}</p> : (
                <>
                    <p data-testid="kg-changes-lights" data-lights={data.lights} style={{ ...muted, margin: 0 }}>
                        {LIGHTS_TEXT[data.lights](t)}
                    </p>
                    <div style={{ ...TYPE.meta, display: 'flex', gap: 6 }}>
                        <span data-testid="kg-changes-state">{set?.running ? t.writing : t.finished}</span>
                        <span>·</span>
                        <span>{filesText(labels, count)}</span>
                    </div>
                    {groups.map((group) => (
                        <section key={group.dir} aria-label={group.dir} style={{ display: 'grid', gap: 2 }}>
                            <h4 style={{ ...TYPE.mono, margin: 0, color: cssVar('muted'), fontWeight: 400 }}>{group.dir}</h4>
                            <ul style={{ margin: 0, padding: 0, display: 'grid', gap: 2 }}>
                                {group.files.map((file) => (
                                    <ChangeRow
                                        key={file.path} file={file} labels={labels} port={data.port} open={openPath === file.path} cloud={cloud} now={now}
                                        inPicture={!!data.rootId && inGraph.has(changeRef(data.rootId, file.path))}
                                        onToggle={() => setOpenPath(openPath === file.path ? null : file.path)}
                                        onShow={() => { if (data.rootId) onShow([changeRef(data.rootId, file.path)]); }}
                                    />
                                ))}
                            </ul>
                        </section>
                    ))}
                    {data.reviewed && data.onUpdateReview && (
                        <div data-testid="kg-changes-keep" style={{ display: 'grid', gap: 6, padding: 10, border: `1px solid ${cssVar('border')}`, borderRadius: 6 }}>
                            <strong style={TYPE.sectionHeading}>{t.keepTitle}</strong>
                            <span style={muted}>{t.keepBody}</span>
                            <button type="button" data-action="update-review" onClick={data.onUpdateReview} style={button}>{fillTemplate(t.keepAction, { files: filesText(labels, count) })}</button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
