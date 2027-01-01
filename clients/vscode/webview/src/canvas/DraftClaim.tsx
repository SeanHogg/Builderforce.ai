import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ConnectionStrip } from '../auth/ConnectionStrip';
import type { InitData } from '../bridge/vscodeBridge';
import { makeT } from '../chat/chatLabels';
import { useDraftClaim } from './useDraftClaim';

const WHY = { failed: 'noticeClaimFailed', plan: 'noticePlanLimitBoard', role: 'sync.state.needsRole' } as const;

/** The screen, and above it why what was made while signed out is not in the workspace, in the web's words where the web has them. */
export function DraftClaim({ init, children }: { init: InitData; children: ReactNode }) {
  const { problem, retry, startNew } = useDraftClaim(init);
  const t = useTranslations('creationCanvas');
  const label = makeT(init.labels);
  const action = problem === 'failed' ? { text: label('app.retry', 'Retry'), run: retry }
    : problem === 'elsewhere' ? { text: label('app.newDraft', 'New draft'), run: startNew } : null;
  return (
    <ConnectionStrip failure={problem && (
      <span role="alert">
        {problem === 'elsewhere' ? label('app.draftElsewhere', 'This draft belongs to another workspace, so it cannot be saved in this one. Switch back to that workspace, or start a new draft here.') : t(WHY[problem])}
        {action && <button type="button" className="bf-canvas-degraded__retry" onClick={action.run}>{action.text}</button>}
      </span>
    )}>{children}</ConnectionStrip>
  );
}
