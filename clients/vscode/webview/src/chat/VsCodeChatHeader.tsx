/** The VS Code chat header and its history and visualization controls. */

import { useMemo } from 'react';
import { HeaderIcon, SurfaceHeader } from '@seanhogg/builderforce-brain-ui';
import type { LabelBundle } from '../bridge/vscodeBridge';
import { makeT, surfaceHeaderLabels } from './chatLabels';

export interface VsCodeChatHeaderProps {
  running: boolean;
  history: { open: boolean; onToggle: () => void; controls: string };
  onNewChat: () => void;
  /** The host's label bundle. */
  bundle: LabelBundle;
  /** The installed extension's version, shown so "do I have the fix?" is answered at a glance. */
  version?: string;
  /** Opens the visualization beside the chat — given only where the board is not drawn here. */
  onVisualize?: () => void;
}

export function VsCodeChatHeader({ running, history, onNewChat, bundle, version, onVisualize }: VsCodeChatHeaderProps) {
  const t = makeT(bundle);
  const headerLabels = useMemo(() => surfaceHeaderLabels(bundle), [bundle]);
  const visualizeLabel = t('app.visualize', 'Open the visualization beside the chat');
  const versionLabel = version ? t('app.version', 'BuilderForce extension version {version}').replace('{version}', version) : '';
  return (
    <SurfaceHeader
      title={null}
      running={running}
      actions={(
        <>
          {version && (
            <span className="bf-shead__version" title={versionLabel} aria-label={versionLabel}>v{version}</span>
          )}
          {onVisualize && (
            <button
              type="button"
              className="bf-shead__btn"
              title={visualizeLabel}
              aria-label={visualizeLabel}
              onClick={onVisualize}
            >
              <HeaderIcon d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" />
            </button>
          )}
        </>
      )}
      history={history}
      onNewChat={onNewChat}
      labels={headerLabels}
    />
  );
}
