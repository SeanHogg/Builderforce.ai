/**
 * The graph as a list — the accessible text alternative to the 2D graph, the map and the 3D
 * scene (PRD 38 §4.6, §5.6). The same data: nodes grouped by placement (partition, else community)
 * (most important first, toned by the active lens), and every finding of every lens.
 *
 * MEM-14: the list reads the ONE node query (`explorer/useNodeExplorer`) — search and the Kind / Origin / Revision
 * filters, whose matches Show in graph highlights, so the graph and the list always hold the same refs. Only a bounded
 * page of matches is laid out ("Show N more" adds the next). The rows are one roving tab stop (arrows move, Enter opens
 * the inspector); a node that cannot be inspected (missing, or withheld from this person) shows a placeholder instead.
 */

import { useId, useMemo } from 'react';
import type { Finding, KNode, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { fillTemplate, type KnowledgeGraphLabels } from './labels';
import type { LensDef } from './lenses';
import { placementLabel } from './placement';
import { kindLabel } from './names';
import { FindingsPanel } from './FindingsPanel';
import type { FindingEvidence, SourceLocation } from './types';
import { cssVar } from './scene/themeColors';
import { button, list, muted, swatch, visuallyHidden } from './styles';
import { LIST_PAGE, nodeAccess, nodeFacts } from './explorer/nodeQuery';
import { NodeQueryBar } from './explorer/NodeQueryBar';
import { NodeRowMeta } from './explorer/NodeProvenance';
import { UnavailableNode } from './explorer/UnavailableNode';
import { useNodeExplorer } from './explorer/useNodeExplorer';
import { useRovingList } from './explorer/useRovingList';
import { SessionsHere } from './viewSpec/sessions/SessionList';
import { TownsHere } from './viewSpec/TownList';

export interface ListFallbackProps {
    graph: KnowledgeGraph;
    nodes: readonly KNode[];
    lens: LensDef;
    labels: KnowledgeGraphLabels;
    selected: string | null;
    onSelect(ref: string): void;
    onShow(refs: string[]): void;
    onCompose?: ((text: string) => void) | undefined;
    evidence?: ((f: Finding) => FindingEvidence[]) | undefined;
    onOpenSource?: ((location: SourceLocation) => void) | undefined;
}

export function ListFallback({ graph, nodes, lens, labels, selected, onSelect, onShow, onCompose, evidence, onOpenSource }: ListFallbackProps) {
    const explorer = useNodeExplorer({ graph, nodes, selected, onSelect });
    const { explored, groups } = explorer;
    const order = useMemo(() => groups.flatMap((g) => g.nodes.map((n) => n.ref)), [groups]);
    const roving = useRovingList(order, explorer.inspect);
    const hintId = useId();
    return (
        <div data-testid="kg-list" style={{ display: 'grid', gap: 16, padding: 12, overflow: 'auto', alignContent: 'start', minWidth: 0 }}>
            <SessionsHere />
            <TownsHere />
            <NodeQueryBar
                query={explorer.query} facets={explored.facets} matches={explored.matches.length} total={explored.total} labels={labels}
                onQuery={explorer.setQuery} onClear={explorer.clear} onShowInGraph={() => onShow(explored.refs)}
            />
            {explorer.unavailable && <UnavailableNode access={explorer.unavailable} labels={labels} />}
            {explorer.withheld > 0 && <p style={{ ...muted, margin: 0 }}>{fillTemplate(labels.explorerWithheld, { count: explorer.withheld })}</p>}
            {explored.matches.length === 0 && <p style={{ ...muted, margin: 0 }}>{labels.explorerNoMatches}</p>}
            <div role="group" aria-label={labels.explorerListLabel} aria-describedby={hintId} onKeyDown={roving.onKeyDown} onFocus={roving.onFocus} style={{ display: 'grid', gap: 16 }}>
                <span id={hintId} style={visuallyHidden}>{labels.explorerListHint}</span>
                {groups.map(({ partition, nodes: members }) => (
                    <section key={partition ?? ''} aria-label={placementLabel(partition, graph, labels)} style={{ display: 'grid', gap: 6 }}>
                        <h3 style={{ margin: 0, fontSize: 12, fontWeight: 700, color: cssVar('muted'), textTransform: 'uppercase', letterSpacing: '.04em' }}>
                            {placementLabel(partition, graph, labels)} <span>({members.length})</span>
                        </h3>
                        <ul style={{ ...list, gap: 4 }}>
                            {members.map((n) => {
                                const style = lens.nodeStyle(n);
                                const active = n.ref === selected;
                                const inspectable = nodeAccess(graph, n.ref) === 'ok';
                                return (
                                    <li key={n.ref}>
                                        <button
                                            type="button"
                                            data-node-row={n.ref}
                                            tabIndex={roving.tabIndexOf(n.ref)}
                                            aria-pressed={active}
                                            aria-disabled={inspectable ? undefined : true}
                                            onClick={() => explorer.inspect(n.ref)}
                                            style={{
                                                display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2, width: '100%', minHeight: 40, padding: '4px 10px',
                                                border: `1px solid ${active ? cssVar('accent') : 'transparent'}`, borderRadius: 8,
                                                background: active ? cssVar('accentSoft') : 'transparent', color: cssVar('text'),
                                                opacity: style.emphasis === 'dim' ? 0.55 : 1, font: 'inherit', fontSize: 13, textAlign: 'start', cursor: 'pointer',
                                            }}
                                        >
                                            <span style={swatch(cssVar(style.tone))} aria-hidden="true" />
                                            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: style.emphasis === 'strong' ? 700 : 400 }}>
                                                {n.label}
                                            </span>
                                            <span style={muted}>{kindLabel(labels, n.kind)}</span>
                                            {n.stale && <span style={{ fontSize: 11, color: cssVar('stale') }}>{labels.legend.stale}</span>}
                                            <NodeRowMeta facts={nodeFacts(n)} labels={labels} />
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
            </div>
            {explored.hidden > 0 && (
                <button type="button" style={{ ...button, justifySelf: 'start' }} onClick={explorer.showMore}>
                    {fillTemplate(labels.explorerShowMore, { count: Math.min(explored.hidden, LIST_PAGE) })}
                </button>
            )}
            <FindingsPanel graph={graph} findings={graph.findings} labels={labels} onShow={onShow} onCompose={onCompose} evidence={evidence} onOpenSource={onOpenSource} />
        </div>
    );
}
