import { dispatchLineageOf, type ContextPack, type RunTask } from '@builderforce/agent-run';
import type { CloudEngineContext } from './cloudAgentEngine';
import type { CloudRunHost } from './cloudRunHost';
import { parseRunDispatch } from './runDispatch';
import { cloudRunId } from '../../domain/execution/cloudRunId';
import { isChildDelegation } from './cloudRunDelegation';
import { cloudAssignedWork } from './cloudWork';

/** Nothing to pack: the prep inlined the PRD, the ticket and the project's facts into the prompt the task carries. */
export const NO_PACK: ContextPack = { focus: [], facts: [], recall: [] };

/** The task: the ticket's prompt, who is asking, and the board's dispatch provenance (§6.9). */
export function taskOf(host: Pick<CloudRunHost, 'opts' | 'taskRow' | 'userContent' | 'systemPrompt' | 'refs'>, rc: CloudEngineContext): RunTask {
  const { opts } = host;
  const stamped = parseRunDispatch(rc.dispatchPayload);
  const child = isChildDelegation(opts.delegation);
  const work = cloudAssignedWork(host);
  const source = child ? 'subagent' : stamped.source ?? (opts.originatingChatId != null ? 'chat' : opts.requiredSignoff ? 'lane-entry' : 'manual');
  return {
    prompt: host.userContent,
    runId: cloudRunId(host.refs.executionId),
    persona: host.systemPrompt,
    ticketId: host.taskRow.id,
    ...(work ? { assignedWork: [work] } : {}),
    projectId: host.refs.projectId,
    ...(opts.originatingChatId != null ? { chatId: opts.originatingChatId } : {}),
    dispatch: {
      source,
      ...(stamped.approvalId ? { approvalId: stamped.approvalId } : {}),
      ...(opts.delegation?.spec ? dispatchLineageOf({ parentRunId: cloudRunId(opts.delegation.spec.parentExecutionId), depth: opts.delegation.spec.depth, owner: opts.delegation.spec.owner }) : {}),
    },
  };
}
