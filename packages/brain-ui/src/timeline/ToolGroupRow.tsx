import { memo } from 'react';
import { ThinkingRow, ToolRow } from './StepRows';
import { LearnRow, RecallRow, ReconcileRow } from './MemoryRows';
import { executionGroupSummary, groupItems, type ToolGroup } from './toolGroups';
import { RetryRow } from './RetryRow';
import type { ExecutionNode } from './executionNodes';
import type { BrainTimelineLabels } from './labels';

function ExecutionRow({ node, labels }: { node: ExecutionNode; labels: BrainTimelineLabels }) {
  switch (node.kind) {
    case 'retry': return <RetryRow node={node} labels={labels} />;
    case 'tool': return <ToolRow node={node} labels={labels} />;
    case 'thinking': return <ThinkingRow node={node} labels={labels} />;
    case 'recall': return <RecallRow node={node} labels={labels} />;
    case 'learn': return <LearnRow node={node} labels={labels} />;
    case 'reconcile': return <ReconcileRow node={node} labels={labels} />;
  }
}

/**
 * A turn's executions - ONE collapsed, expandable section above its reply. Native disclosures keep keyboard support and
 * the reader's expansion while calls append. Collapsed by default, on every surface.
 */
export const ToolGroupRow = memo(function ToolGroupRow({ group, labels }: { group: ToolGroup; labels: BrainTimelineLabels }) {
  const summary = executionGroupSummary(group, labels);
  const failures = group.tools.filter((tool) => tool.isError).length;
  return (
    <li className="bf-tl__item bf-tl__item--tool-group">
      <span className="bf-tl__gutter">
        <span className="bf-tl__dot bf-tl__dot--muted" aria-hidden>
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor">
            <rect x="2" y="2" width="4" height="4" rx="1" />
            <rect x="10" y="2" width="4" height="4" rx="1" />
            <rect x="2" y="10" width="4" height="4" rx="1" />
            <rect x="10" y="10" width="4" height="4" rx="1" />
          </svg>
        </span>
      </span>
      <div className="bf-tl__body">
        <details className="bf-tl__tool-group">
          <summary className="bf-tl__tool-group-head">
            <span className="bf-tl__tool-group-label" title={summary}>{summary}</span>
            {failures > 0 && <span className="bf-tl__tool-group-failed">{labels.toolGroupFailed.replace('{count}', String(failures))}</span>}
            <span className="bf-tl__tool-group-caret" aria-hidden>▸</span>
          </summary>
          <ol className="bf-tl bf-tl__tool-group-list">
            {groupItems(group).map((node) => <ExecutionRow key={node.key} node={node} labels={labels} />)}
          </ol>
        </details>
      </div>
    </li>
  );
});
