// No 'use client': rendered only inside `CreationNode.tsx`'s client boundary.
import { useTranslations } from 'next-intl';
import { configSummary, nodeKindBlurb, NODE_GROUP_KEYS, NODE_KIND_MAP } from '@/domains/workflow/domain/stepCatalog';
import { stepConfigOf, stepInputsOf, stepKindOf, stepOutputsOf } from '@/domains/workflow/domain/flowStepObject';
import { isMultiOutletKind, stepOutlets } from '@/domains/workflow/domain/stepOutlets';
import { integrationForConfig } from '@/domains/workflow/domain/stepIntegrations';
import { useSessionName } from '@/lib/useSessionName';
import type { CreationNodeData } from './types';
import styles from './styles/bodies.module.css';
import { liveStepDotClass, normalizeLiveStepStatus } from './liveGraphStatus';

/**
 * ONE EXECUTABLE STEP, DRAWN ON THE BOARD.
 *
 * ── WHY THE OUTLETS ARE AT THE BOTTOM ────────────────────────────────────────
 * Every object on this board has one way on. That is the right shape for "and
 * then", and it is the wrong shape for a decision — a switch with five cases had
 * ONE way out, so which case went where existed only in the author's head (and in
 * a `filter` step on each arm re-testing what the switch had already decided).
 *
 * A step that decides names its outlets along the BOTTOM, one per case: the arms
 * of a decision are siblings, and reading them as a row says so. See
 * `FlowStepOutletRail`, which the card draws under this body.
 *
 * ── WHAT THE CARD SAYS ───────────────────────────────────────────────────────
 * The family (Flow Control, Tools, AI Agents …), the one line of config that
 * identifies the call (`twilio · send_sms`, `openai · gpt-4o`) and the two data
 * contracts the author declared. The summary comes from the catalog rather than
 * from here, so the canvas card, the builder node, the 3D card and the inspector
 * cannot describe the same step four ways.
 *
 * Self-contained: it takes the object's data and edits nothing. Everything it
 * needs to draw is derivable from that data plus the catalog.
 */

export function FlowStepBody({ data }: { data: CreationNodeData }) {
  const t = useTranslations('creationCanvas');
  const tStep = useTranslations('evermindBuild');
  const sessionName = useSessionName();
  const stepKind = stepKindOf(data);
  const config = stepConfigOf(data);
  const meta = NODE_KIND_MAP[stepKind];
  const integration = integrationForConfig(config);
  // A nested canvas is named as every list of sessions names it; one chosen before names were recorded keeps its id.
  const summary = configSummary(stepKind, config.canvasTitle ? { ...config, canvasTitle: sessionName(config.canvasTitle) } : config);
  const inputs = stepInputsOf(data);
  const outputs = stepOutputsOf(data);
  const liveStatus = typeof data.workflowRunStatus === 'string'
    ? normalizeLiveStepStatus(data.workflowRunStatus)
    : null;

  return (
    <div className={styles.flowStep}>
      <div className={styles.flowStepFamily} data-testid="flow-step-family">
        {meta ? tStep(`nodeGroup.${NODE_GROUP_KEYS[meta.group]}`) : stepKind}
      </div>
      {liveStatus && (
        <div className={styles.flowStepRunStatus} data-testid="flow-step-run-status" data-status={liveStatus}>
          <span className={liveStepDotClass(liveStatus, styles)} />
        </div>
      )}
      <p className={styles.flowStepSummary}>
        {summary || (meta ? nodeKindBlurb(meta, tStep) : '')}
      </p>
      {integration && <span className={styles.flowStepChip} data-tone="integration">{integration.label}</span>}

      {(inputs.length > 0 || outputs.length > 0) && (
        <dl className={styles.flowStepContract}>
          {inputs.length > 0 && (
            <div>
              <dt>{t('flowStep.dataIn')}</dt>
              <dd>{inputs.map((binding) => binding.key).join(' · ')}</dd>
            </div>
          )}
          {outputs.length > 0 && (
            <div>
              <dt>{t('flowStep.dataOut')}</dt>
              <dd>{outputs.map((output) => output.key).join(' · ')}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

/**
 * The decision, drawn: the named ways out of a step that decides, in the order the
 * executor evaluates them, with the fallback marked as the last resort it is. Nothing
 * for every other object, which has one unconditional "and then".
 *
 * Its own component because the card names the outlets at every density (`CreationNode`).
 * An arm is drawn from an outlet in the World or the Outline (`stepOutletsOf`).
 */
export function FlowStepOutletRail({ data }: { data: CreationNodeData }) {
  const stepKind = stepKindOf(data);
  if (data.kind !== 'flowStep' || !isMultiOutletKind(stepKind)) return null;
  const outlets = stepOutlets(stepKind, stepConfigOf(data));
  return (
    <div className={styles.flowStepOutlets} data-testid="flow-step-outlets">
      {outlets.map((outlet) => (
        <span key={outlet.id} className={styles.flowStepOutlet} data-fallback={outlet.fallback ? 'true' : undefined}>
          <b>{outlet.name}</b>
          {(outlet.condition || outlet.match) && <small>{outlet.condition || outlet.match}</small>}
        </span>
      ))}
    </div>
  );
}
