import { memo } from 'react';
import type { RetryNode } from './toolGroups';
import { retryLine, type RetryLabels } from './retryStep';

/** One `run.retry` line inside a turn's executions group — muted, theme tokens only. */
export const RetryRow = memo(function RetryRow({ node, labels }: { node: RetryNode; labels: RetryLabels }) {
  return (
    <li className="bf-tl__item bf-tl__item--retry">
      <div className="bf-tl__body">
        <span className="bf-tl__retry-line">{retryLine(node, labels)}</span>
      </div>
    </li>
  );
});
