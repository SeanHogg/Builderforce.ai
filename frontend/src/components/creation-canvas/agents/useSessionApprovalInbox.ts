import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { foldProtocol, type AskDecision, type WorldState } from '@builderforce/agent-world';
import { isCanvasAgentToolKey } from '@builderforce/creation-canvas-contract';
import { useErrorText } from '@/i18n/useErrorMessage';
import { approvalsApi } from '@/lib/builderforceApi';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { toolLabelKey } from '@/lib/sessionAgents/agentDuty';
import { refreshSessionApprovals, useSessionApprovals } from '@/lib/sessionAgents/sessionApprovals';
import { refreshSessionRun, refreshSessionRuns } from '@/lib/sessionAgents/sessionRuns';
import type { SessionApproval } from '@/lib/sessionAgentsApi';
import { serverSessionOf, useCanvasBoardBridge } from '../canvasBoardBridge';
import { creationObjectName } from '../creationObjectRegistry';
import { worldFigureId } from './useSessionAgentWorld';

/** The World as it is, and where an answer given in it goes. */
export interface WorldAskDesk {
  worldState: WorldState;
  onAnswer(decision: AskDecision): Promise<void>;
}

/** Its id as an ask in the World: apart from the chat's and the workforce's own. */
const askIdOf = (approval: Pick<SessionApproval, 'id'>) => `approval:${approval.id}`;
/** Whose figure asks: a cloud run has one of its own. */
const askerOf = (approval: SessionApproval) => approval.agentRef ?? `cloud-run:${approval.executionId ?? approval.id}`;
const isQuestion = ({ kind }: Pick<SessionApproval, 'kind'>) => kind !== 'approval';

/**
 * What waits for a person in the session, asked in the World: its agents' changes, and its projects' cloud runs. The answer is
 * given to the approval record itself, the same one every other inbox decides; any other ask goes on to its own desk.
 */
export function useSessionApprovalInbox(desk: WorldAskDesk): WorldAskDesk {
  const board = useCanvasBoardBridge();
  const t = useTranslations('sessionAgents');
  const errorText = useErrorText();
  // Somebody who may not edit the board is not asked about changes to it.
  const sessionId = board?.edits ? serverSessionOf(board) : null;
  const waiting = useSessionApprovals(sessionId);
  const objects = board?.objects;
  const worldState = useMemo(() => {
    if (waiting.length === 0) return desk.worldState;
    let state = desk.worldState;
    const present = new Set(state.agents.map(({ id }) => id));
    const objectOf = new Map((objects ?? []).map((object) => [object.id, object]));
    for (const approval of waiting) {
      const agentId = worldFigureId(state, askerOf(approval));
      const stamp = { seq: 0, ts: Date.parse(approval.createdAt) || 0 };
      if (!present.has(agentId)) {
        present.add(agentId);
        state = foldProtocol(state, { type: 'agent.joined', agentId, role: approval.agentName ?? agentId, ...(approval.agentName ? { name: approval.agentName } : {}), source: 'workforce' }, stamp);
      }
      const edit = approval.canvasEdit;
      const ids = edit?.objectIds ?? [];
      const names = ids.flatMap((id) => { const object = objectOf.get(id); return object ? [creationObjectName(object.data)] : []; });
      const action = edit && isCanvasAgentToolKey(edit.tool) ? t(`access.tool.${toolLabelKey(edit.tool)}` as 'access.tool.objects_add') : null;
      state = foldProtocol(state, {
        type: 'agent.waiting', agentId, askId: askIdOf(approval), kind: isQuestion(approval) ? 'question' : 'approval', options: [],
        question: action ? (names.length > 0 ? t('ask.change', { action, objects: names.join(', ') }) : action) : approval.description,
        tool: edit?.tool ?? approval.actionType, ...(ids[0] ? { place: objectPlaceId(ids[0]) } : {}),
      }, stamp);
    }
    return state;
  }, [desk.worldState, waiting, objects, t]);

  const onAnswer = async (decision: AskDecision) => {
    const approval = waiting.find((candidate) => askIdOf(candidate) === decision.askId);
    if (!approval) return desk.onAnswer(decision);
    const answer = decision.answer?.trim();
    try {
      await approvalsApi.decide(approval.id, isQuestion(approval) && decision.approved
        ? { status: 'answered', responseText: answer ?? '' }
        : { status: decision.approved ? 'approved' : 'rejected', ...(answer ? { reviewNote: answer } : {}) });
      // "Not now" refuses this one thing and nothing after it: say so, or it reads as put off.
      if (!decision.approved) board?.notice(t('ask.declined', { name: approval.agentName ?? worldFigureId(worldState, askerOf(approval)) }));
    } catch (error) {
      // error-logging: the API client has reported the failed request. Thrown on, so the card stays open and never reads as answered.
      const message = t('ask.failed', { reason: errorText(error) });
      board?.notice(message);
      throw new Error(message, { cause: error });
    } finally {
      // Decided here or by someone else meanwhile: either way the list has moved on.
      refreshSessionApprovals(board!.sessionId);
      // An allowed change is a new step of its run, and one less waits: its panel shows both.
      const runId = approval.canvasEdit?.runId;
      if (runId) {
        refreshSessionRun(board!.sessionId, runId);
        refreshSessionRuns(board!.sessionId);
      }
    }
  };
  return { worldState, onAnswer };
}
