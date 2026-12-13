/**
 * What the host needs to know to run THIS chat's turns, and the switches that shape them: the auto-approve gate, the
 * models this tenant may run, and the run context the extension host reads (`setHostRunContext`).
 *
 * Auto-approve skips the per-action confirm prompt. The gate is the SHARED hook (the flag is read through a REF, because a
 * run's tool loop captures `needsConfirm` at run START). Persisted per surface policy: off by default in the editor, where a
 * mutating tool touches the real working tree; `defaultOn` carries the SETTING so a change reaches an open panel. The
 * predicate itself is evaluated by the host (`nativeNeedsConfirm`); this panel owns the switch and tells the host when it moves.
 */

import { useEffect, useMemo } from 'react';
import { localAgentIdOf, useToolConfirmationGate, type BrainPersonaChoice } from '@seanhogg/builderforce-brain-embedded';
import type { AuthedFetch } from '../bridge/authedFetch';
import type { InitData } from '../bridge/vscodeBridge';
import { autoApprovePersistence } from '../run/autoApprove';
import { setHostRunContext } from '../run/hostRunDriver';
import { makeT, promptMenuLabels } from './chatLabels';
import { useComposerModels } from './useComposerModels';

export function useHostRunBinding({ init, apiReq, chatId, persona, personaModelId }: {
  init: InitData;
  apiReq: AuthedFetch;
  chatId: number | null;
  persona: BrainPersonaChoice;
  personaModelId: string | null | undefined;
}) {
  const autoApproveSetting = init.autoApproveDefault ?? false;
  const { autoApprove, setAutoApprove: setAutoApproveMode, answerQuestion: autoAnswerQuestion } = useToolConfirmationGate({
    isMutating: () => true,
    persistence: useMemo(() => autoApprovePersistence(autoApproveSetting), [autoApproveSetting]),
    defaultOn: autoApproveSetting,
  });

  // Which models this tenant may run, which one is in force and who pays for it. Keyed on
  // the host's bundle, not on `t` (rebuilt every render), so the catalogue fetch re-runs
  // on a new init frame rather than on every keystroke.
  const paidCostDetail = useMemo(
    () => promptMenuLabels(makeT(init.labels), init.modelLabels).paidCostDetail,
    [init.labels, init.modelLabels],
  );
  const models = useComposerModels(init, apiReq, paidCostDetail);
  const { modelSurface } = models;

  // The host runs the loop, so it needs what only this panel knows: WHICH chat it shows,
  // the Auto-mode switch, the picker's surface (the host's stall failover ordering) and the
  // persona's model (the host decides whether it applies).
  useEffect(() => {
    // Only an agent the host lists AND found installed runs locally; a stale pick falls through to the Brain.
    const picked = localAgentIdOf(persona);
    const localAgent = picked && init.localAgents?.some((a) => a.id === picked && a.available) ? picked : undefined;
    setHostRunContext({
      chatId, autoApprove, modelSurface,
      ...(personaModelId ? { personaModel: personaModelId } : {}),
      ...(localAgent ? { localAgent } : {}),
    });
  }, [chatId, autoApprove, modelSurface, personaModelId, persona, init.localAgents]);

  return { autoApprove, setAutoApproveMode, autoAnswerQuestion, models };
}
