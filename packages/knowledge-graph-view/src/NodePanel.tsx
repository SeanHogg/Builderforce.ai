/**
 * One node, read: what it is, where it came from, whether it went stale, and what is
 * remembered about it (its facts and claims). *Add fact* writes a `human` fact anchored
 * to it that every host and agent sees. A fact node offers *Delete fact* only when the
 * SOURCE says this viewer may (its author or a project admin, PRD 38 §8.3); the delete
 * is confirmed through the host's destructive confirmation, or an inline two-step.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Finding, KNode, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { AntiPatternBlock } from './AntiPatternBlock';
import type { TowerHighlight } from './surface/towerHighlight';
import type { KnowledgeGraphLabels } from './labels';
import { formatBytes } from '@builderforce/format-bytes';
import { knowledgeAbout, nodeIndex } from './graphModel';
import { kindLabel, packLabel } from './names';
import { PartitionPicker } from './PartitionPicker';
import { HiddenPartners } from './surface/HiddenPartners';
import { placementKeyOf, placementRowText } from './placement';
import { cssVar } from './scene/themeColors';
import { button, input, list, muted, primaryButton, quietButton } from './styles';
import type { FactActions, KnowledgeConfirm, KnowledgeGraphSource, SourceLocation } from './types';
import { nodeFacts } from './explorer/nodeQuery';
import { NodeProvenanceRows } from './explorer/NodeProvenance';

export interface NodePanelProps {
    graph: KnowledgeGraph;
    nodeRef: string;
    labels: KnowledgeGraphLabels;
    source: KnowledgeGraphSource;
    confirm?: KnowledgeConfirm | undefined;
    onTrace(): void;
    onSelect(ref: string): void;
    onChanged(): void;
    /** Shows the files of a partition (the Partition row's picker). Absent ⇒ the row is plain text. */
    onShow?: ((refs: string[]) => void) | undefined;
    /** Opens the Resolve flow on a finding (the anti-pattern block's Fix). Absent ⇒ Fix is disabled. */
    onResolve?: ((finding: Finding) => void) | undefined;
    /** Lights an anti-pattern's files in the Tower (the block's Show in Tower). Absent ⇒ it is disabled. */
    onShowInTower?: ((highlight: TowerHighlight, refs: string[]) => void) | undefined;
    /** Opens the node's source file (the Source row's link). Absent ⇒ the path is plain text. */
    onOpenSource?: ((location: SourceLocation) => void) | undefined;
}

function Row({ name, value }: { name: string; value: string }) {
    return (
        <div style={{ display: 'flex', gap: 8, fontSize: 12 }}>
            <dt style={{ ...muted, minWidth: 88 }}>{name}</dt>
            <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{value}</dd>
        </div>
    );
}

function KnowledgeList({ title, nodes, labels, onSelect }: { title: string; nodes: KNode[]; labels: KnowledgeGraphLabels; onSelect(ref: string): void }) {
    if (nodes.length === 0) return null;
    return (
        <section style={{ display: 'grid', gap: 6 }}>
            <h3 style={{ margin: 0, fontSize: 12, fontWeight: 700 }}>{title}</h3>
            <ul style={list}>
                {nodes.map((n) => (
                    <li key={n.ref}>
                        <button type="button" onClick={() => onSelect(n.ref)} style={{ ...quietButton, width: '100%', textAlign: 'start', whiteSpace: 'normal', borderRadius: 8 }}>
                            {n.label}
                            {n.stale && <span style={{ ...muted, display: 'block' }}>{labels.staleMark}</span>}
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function NodePanel({ graph, nodeRef, labels, source, confirm, onTrace, onSelect, onChanged, onShow, onResolve, onShowInTower, onOpenSource }: NodePanelProps) {
    const node = useMemo(() => nodeIndex(graph).get(nodeRef), [graph, nodeRef]);
    const about = useMemo(() => knowledgeAbout(graph, nodeRef), [graph, nodeRef]);
    const [draft, setDraft] = useState('');
    const [saved, setSaved] = useState(false);
    /** The last write that failed, shown until the person edits or tries again. */
    const [failure, setFailure] = useState<'save' | 'delete' | null>(null);
    const [busy, setBusy] = useState(false);
    /** A delete in flight (the host's confirmation included): a second click is ignored, and the button says so. */
    const [deleting, setDeleting] = useState(false);
    const deleteInFlight = useRef(false);
    const [actions, setActions] = useState<FactActions | undefined>(undefined);
    const [arming, setArming] = useState(false);
    const isFact = node !== undefined && node.origin !== 'extracted' && node.ref.startsWith('fact:');
    /** A stored binary file (image, font, archive, unextractable document): memory marks it with `badges.asset === 1`. */
    const asset = node?.badges?.asset === 1;

    useEffect(() => {
        let live = true;
        setActions(undefined);
        setArming(false);
        setFailure(null);
        if (isFact && source.factActions) {
            source.factActions(nodeRef).then((a) => { if (live) setActions(a); }).catch(() => undefined);
        }
        return () => { live = false; };
    }, [isFact, nodeRef, source]);

    if (!node) return null;

    const save = async () => {
        if (!source.rememberFact || !draft.trim() || busy) return;
        setBusy(true);
        setFailure(null);
        try {
            await source.rememberFact({ content: draft.trim(), ref: nodeRef, rootId: graph.scope.rootId });
        } catch {
            // The draft stays: the person's words are never lost to a failed write.
            setFailure('save');
            setBusy(false);
            return;
        }
        setBusy(false);
        setDraft('');
        setSaved(true);
        onChanged();
    };

    const remove = async () => {
        if (!actions?.delete || deleteInFlight.current) return;
        if (!confirm && !arming) {
            setArming(true);
            return;
        }
        deleteInFlight.current = true;
        setDeleting(true);
        let deleted = false;
        try {
            // A confirmation that cannot be asked (it threw) is a "no": nothing is deleted, and it is not a failed delete.
            const approved = confirm ? await Promise.resolve().then(() => confirm(labels.deleteFactConfirm)).catch(() => false) : true;
            if (approved) {
                setFailure(null);
                try {
                    await actions.delete();
                    deleted = true;
                } catch {
                    setArming(false);
                    setFailure('delete');
                }
            }
        } finally {
            deleteInFlight.current = false;
            setDeleting(false);
        }
        if (deleted) onChanged();
    };

    return (
        // `color` is set explicitly so the panel never inherits an unreadable foreground from a
        // host chrome wrapper — the body reads `--kg-text`, the muted rows via `styles.muted`.
        <div style={{ display: 'grid', gap: 14, color: cssVar('text') }}>
            <strong style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{node.label}</strong>
            {node.stale && <p role="status" style={{ margin: 0, fontSize: 12, color: cssVar('violation') }}>{labels.staleMark}</p>}
            <AntiPatternBlock graph={graph} nodeRef={nodeRef} labels={labels} onResolve={onResolve} onShowInTower={onShowInTower} />
            <dl style={{ margin: 0, display: 'grid', gap: 4 }}>
                <Row name={labels.nodeKind} value={kindLabel(labels, node.kind)} />
                <Row name={labels.nodePack} value={packLabel(labels, node.pack)} />
                {onShow
                    ? (
                        <div style={{ display: 'flex', gap: 8, fontSize: 12, alignItems: 'center' }}>
                            <dt style={{ ...muted, minWidth: 88 }}>{labels.nodePartition}</dt>
                            <dd style={{ margin: 0 }}><PartitionPicker graph={graph} value={placementKeyOf(node)} caption={placementRowText(node, graph, labels)} labels={labels} onShow={onShow} /></dd>
                        </div>
                    )
                    : <Row name={labels.nodePartition} value={placementRowText(node, graph, labels)} />}
                <Row name={labels.nodeOrigin} value={labels.origins[node.origin]} />
                <NodeProvenanceRows facts={nodeFacts(node)} labels={labels} onOpenSource={onOpenSource} />
                {asset && typeof node.badges?.mediaType === 'string' && <Row name={labels.nodeMediaType} value={node.badges.mediaType} />}
                {asset && Number.isFinite(Number(node.badges?.size)) && <Row name={labels.nodeSize} value={formatBytes(Number(node.badges?.size))} />}
            </dl>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" style={button} onClick={onTrace}>{labels.trace}</button>
                {actions?.delete && (
                    <button type="button" style={{ ...button, color: cssVar('violation') }} disabled={deleting} aria-busy={deleting} onClick={() => void remove()}>
                        {arming ? labels.confirmDelete : labels.deleteFact}
                    </button>
                )}
                {arming && <button type="button" style={quietButton} onClick={() => setArming(false)}>{labels.cancel}</button>}
            </div>
            {failure === 'delete' && <p role="alert" style={{ margin: 0, fontSize: 12, color: cssVar('errorText') }}>{labels.factDeleteFailed}</p>}
            <HiddenPartners graph={graph} nodeRef={nodeRef} labels={labels} onSelect={onSelect} />
            <KnowledgeList title={labels.factsTitle} nodes={about.facts} labels={labels} onSelect={onSelect} />
            <KnowledgeList title={labels.claimsTitle} nodes={about.claims} labels={labels} onSelect={onSelect} />
            {about.facts.length === 0 && about.claims.length === 0 && <p style={{ ...muted, margin: 0 }}>{asset ? labels.assetNoFacts : labels.noFacts}</p>}
            {source.rememberFact && !isFact && !asset && (
                <form onSubmit={(e) => { e.preventDefault(); void save(); }} style={{ display: 'grid', gap: 8 }}>
                    <label style={{ fontSize: 12, fontWeight: 700 }} htmlFor={`kg-fact-${nodeRef}`}>{labels.addFact}</label>
                    <textarea
                        id={`kg-fact-${nodeRef}`}
                        value={draft}
                        placeholder={labels.addFactPlaceholder}
                        onChange={(e) => { setDraft(e.target.value); setSaved(false); setFailure(null); }}
                        rows={3}
                        style={{ ...input, padding: 10, resize: 'vertical' }}
                    />
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <button type="submit" style={primaryButton} disabled={!draft.trim() || busy}>{labels.saveFact}</button>
                        {saved && <span role="status" style={muted}>{labels.factSaved}</span>}
                        {failure === 'save' && <span role="alert" style={{ fontSize: 12, color: cssVar('errorText') }}>{labels.factSaveFailed}</span>}
                    </div>
                </form>
            )}
        </div>
    );
}
