/**
 * The run action for the chosen mode, the stop button and the live status line. Behavior
 * training on the notebook executor has no in-browser run: its action is the notebook export.
 * Creating a workspace training job (the notebook export, or a run on workspace data) is a
 * Developer action: a viewer sees it disabled with the role sentence, never hidden.
 */
import { useStudioHost, useStudioRoleGate, useStudioT } from '../../host/ModelStudioHost';
import type { NotebookOutput } from '../../client';
import type { TrainingMode } from '../../types';
import { NotebookExportAction } from './NotebookExportAction';

interface TrainingRunControlsProps {
  mode: TrainingMode;
  isTraining: boolean;
  /** Why the mode's run cannot start right now (missing input, refused corpus…). */
  blocked: boolean;
  notebook: boolean;
  /** The notebook needs a workspace job; local-only data never leaves the browser. */
  notebookNeedsWorkspace: boolean;
  /** The run creates a workspace training job (the server's Developer-only `POST /training`). */
  createsJob: boolean;
  status: string | null;
  onRun: () => void;
  onStop: () => void;
  onExportNotebook: (outputs: NotebookOutput[]) => Promise<void>;
}

const RUN_LABEL: Record<TrainingMode, string> = {
  behavior: 'startTraining',
  memory: 'trainMemory',
  hybrid: 'startHybrid',
  mamba: 'trainMamba',
};

export function TrainingRunControls(props: TrainingRunControlsProps) {
  const t = useStudioT('aiTraining');
  const { Button } = useStudioHost().ui;
  const developerGate = useStudioRoleGate('developer');
  if (props.mode === 'behavior' && props.notebook) {
    return (
      <div className="space-y-1">
        <NotebookExportAction
          disabled={props.blocked || props.notebookNeedsWorkspace || !developerGate.allowed}
          title={developerGate.hint}
          onExport={props.onExportNotebook}
        />
        {props.notebookNeedsWorkspace && <p className="text-xs" style={{ color: 'var(--warning-text)' }}>{t('notebookNeedsWorkspace')}</p>}
      </div>
    );
  }
  const roleBlocked = props.createsJob && !developerGate.allowed;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="primary"
          className="flex-1"
          onClick={props.onRun}
          disabled={props.isTraining || props.blocked || roleBlocked}
          title={roleBlocked ? developerGate.hint : undefined}
        >
          {props.isTraining ? t('training') : t(RUN_LABEL[props.mode])}
        </Button>
        {props.isTraining && (
          <Button type="button" variant="danger" onClick={props.onStop}>
            {t('stop')}
          </Button>
        )}
      </div>
      {props.isTraining && props.status && <div role="status" className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>{props.status}</div>}
    </div>
  );
}
