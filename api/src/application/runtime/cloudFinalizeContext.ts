import type { TicketRepoContext } from '../repos/commitFileAsPendingChange';

/** Identity shared by the phases that land a completed cloud run. Branch cleanup only needs the task id. */
export interface CloudFinalizeContext<Task extends { id: number } = { id: number; title: string }> {
  tenantId: number;
  cloudAgentRef: string | undefined;
  executionId: number;
  taskRow: Task;
  agentLabel: string;
  repoCtx: TicketRepoContext | null;
}
