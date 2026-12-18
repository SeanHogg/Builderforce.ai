/**
 * Where a node came from, read from the ONE `nodeFacts` reading: its source file (a link that opens it, when the host
 * can open sources) and the revision it was read or judged from. The inspector shows these as rows (`NodeProvenanceRows`);
 * the node list shows the same reading, compact, under each row's label (`NodeRowMeta`).
 */

import type { KnowledgeGraphLabels } from '../labels';
import { cssVar } from '../scene/themeColors';
import { MONO, muted, quietButton } from '../styles';
import type { SourceLocation } from '../types';
import { shortRevision, type NodeFacts } from './nodeQuery';

type Labels = Pick<KnowledgeGraphLabels, 'explorerSourceLabel' | 'explorerOpenSource' | 'explorerNoSource' | 'explorerRevisionLabel' | 'explorerRevisionNone' | 'legend'>;

/** The revision as shown: the short hash, or "Not recorded"; a stale node says so after it. */
export function revisionText(facts: NodeFacts, labels: Labels): string {
    const base = facts.revision ? shortRevision(facts.revision) : labels.explorerRevisionNone;
    const stale = facts.stale ? labels.legend.stale : undefined;
    return stale ? `${base} · ${stale}` : base;
}

/** The location a source link opens: the node's line when the pack recorded one, else the file's top. */
export function sourceLocationOf(facts: NodeFacts): SourceLocation | null {
    if (!facts.path) return null;
    const line = facts.line ?? 1;
    return { path: facts.path, startLine: line, endLine: line };
}

const ROW = { display: 'flex', gap: 8, fontSize: 12, alignItems: 'center', flexWrap: 'wrap' } as const;
const NAME = { ...muted, minWidth: 88 } as const;

export function NodeProvenanceRows({ facts, labels, onOpenSource }: { facts: NodeFacts; labels: Labels; onOpenSource?: ((location: SourceLocation) => void) | undefined }) {
    const location = sourceLocationOf(facts);
    return (
        <>
            <div data-testid="kg-node-source" style={ROW}>
                <dt style={NAME}>{labels.explorerSourceLabel}</dt>
                <dd style={{ margin: 0, minWidth: 0, overflowWrap: 'anywhere' }}>
                    {location && onOpenSource
                        ? (
                            <button type="button" aria-label={`${labels.explorerOpenSource}: ${location.path}`} onClick={() => onOpenSource(location)}
                                style={{ ...quietButton, minHeight: 0, padding: '2px 6px', borderRadius: 6, color: cssVar('accent'), textDecoration: 'underline', whiteSpace: 'normal', textAlign: 'start' }}>
                                {location.path}{facts.line ? `:${facts.line}` : ''}
                            </button>
                        )
                        : location ? location.path : labels.explorerNoSource}
                </dd>
            </div>
            <div data-testid="kg-node-revision" style={ROW}>
                <dt style={NAME}>{labels.explorerRevisionLabel}</dt>
                <dd style={{ margin: 0, fontFamily: MONO, overflowWrap: 'anywhere' }}>{revisionText(facts, labels)}</dd>
            </div>
        </>
    );
}

/** The same reading, compact, under a list row's label: the source path (when it is not the label) and the revision. */
export function NodeRowMeta({ facts, labels }: { facts: NodeFacts; labels: Labels }) {
    const path = facts.path && facts.path !== facts.label ? facts.path : null;
    return (
        <span data-node-meta style={{ ...muted, flexBasis: '100%', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11, paddingInlineStart: 18 }}>
            {/* The row says Stale beside its label already, so the meta reads the revision alone. */}
            {path ? `${path} · ` : ''}{labels.explorerRevisionLabel} {revisionText({ ...facts, stale: false }, labels)}
        </span>
    );
}
