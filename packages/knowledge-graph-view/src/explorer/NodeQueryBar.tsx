/**
 * The node list's search and filters (MEM-14): the filter box, Kind, Origin (where the knowledge came from) and
 * Revision (current / stale), the match count, Show in graph (the same refs the list shows, highlighted in the graph)
 * and Clear. Presentational: the query and its facets come from `useNodeExplorer`. Wraps to one control per row at 360px.
 */

import type { Origin } from '@seanhogg/builderforce-memory/knowledge';
import { fillTemplate, type KnowledgeGraphLabels } from '../labels';
import { kindLabel } from '../names';
import { button, input, muted, quietButton } from '../styles';
import { isEmptyQuery, type NodeQuery, type QueryFacets, type RevisionFilter } from './nodeQuery';

export interface NodeQueryBarProps {
    query: NodeQuery;
    facets: QueryFacets;
    matches: number;
    total: number;
    labels: KnowledgeGraphLabels;
    onQuery(patch: Partial<NodeQuery>): void;
    onClear(): void;
    /** Highlights every match in the graph. Absent ⇒ no Show in graph button. */
    onShowInGraph?: (() => void) | undefined;
}

const ANY = '';
const field = { display: 'grid', gap: 4, flex: '1 1 140px', minWidth: 0, fontSize: 12 } as const;

export function NodeQueryBar({ query, facets, matches, total, labels, onQuery, onClear, onShowInGraph }: NodeQueryBarProps) {
    const revisions: Array<[RevisionFilter, string]> = [['all', labels.explorerAnyOption], ['current', labels.explorerRevisionCurrent], ['stale', labels.explorerRevisionStale]];
    return (
        <div data-testid="kg-node-query" role="search" style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}>
                <label style={{ ...field, flex: '2 1 200px' }}>
                    <span style={muted}>{labels.explorerSearchLabel}</span>
                    <input
                        type="search" value={query.text} placeholder={labels.explorerSearchPlaceholder} aria-label={labels.explorerSearchLabel}
                        onChange={(e) => onQuery({ text: e.target.value })} style={input}
                    />
                </label>
                <label style={field}>
                    <span style={muted}>{labels.nodeKind}</span>
                    <select value={query.kind ?? ANY} aria-label={labels.nodeKind} onChange={(e) => onQuery({ kind: e.target.value || null })} style={input}>
                        <option value={ANY}>{labels.explorerAnyOption}</option>
                        {facets.kinds.map((k) => <option key={k} value={k}>{kindLabel(labels, k)}</option>)}
                    </select>
                </label>
                <label style={field}>
                    <span style={muted}>{labels.nodeOrigin}</span>
                    <select value={query.origin ?? ANY} aria-label={labels.nodeOrigin} onChange={(e) => onQuery({ origin: (e.target.value || null) as Origin | null })} style={input}>
                        <option value={ANY}>{labels.explorerAnyOption}</option>
                        {facets.origins.map((o) => <option key={o} value={o}>{labels.origins[o]}</option>)}
                    </select>
                </label>
                <label style={field}>
                    <span style={muted}>{labels.explorerRevisionLabel}</span>
                    <select value={query.revision} aria-label={labels.explorerRevisionLabel} onChange={(e) => onQuery({ revision: e.target.value as RevisionFilter })} style={input}>
                        {revisions.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                    </select>
                </label>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span role="status" style={{ ...muted, flex: '1 1 auto' }}>{fillTemplate(labels.explorerMatches, { shown: matches, total })}</span>
                {onShowInGraph && <button type="button" style={button} disabled={matches === 0 || isEmptyQuery(query)} onClick={onShowInGraph}>{labels.explorerShowInGraph}</button>}
                {!isEmptyQuery(query) && <button type="button" style={quietButton} onClick={onClear}>{labels.explorerClear}</button>}
            </div>
        </div>
    );
}
