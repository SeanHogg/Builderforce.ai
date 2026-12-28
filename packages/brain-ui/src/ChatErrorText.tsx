import { useState } from 'react';
import type { ChatErrorAction } from '@seanhogg/builderforce-brain-embedded';
import type { ChatErrorBannerLabels } from './ChatErrorBanner';
import { chatErrorMessage } from './chatErrorMessage';

/** Keep provider attempts in the trace and let the reader choose when to see them. */
export function ChatErrorText({ error, action, labels, completionFailed }: {
  completionFailed: boolean;
  error: string;
  action: ChatErrorAction | null;
  labels: ChatErrorBannerLabels;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!completionFailed || action) return <>{chatErrorMessage(error, action, labels)}</>;
  return <>
    {labels.providerUnavailable}
    <details onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary style={{ cursor: 'pointer' }}>{labels.providerDetails}</summary>
      {expanded && <code style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{error}</code>}
    </details>
  </>;
}
