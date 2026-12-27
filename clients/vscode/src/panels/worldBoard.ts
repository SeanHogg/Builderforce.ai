import * as vscode from "vscode";
import { DEFAULT_HIDE_DONE, type BfTask, invalidateTasks, listTasks, updateTaskStatus } from "../bfApi";
import { TASK_LANES, TASK_LANE_KEYS } from "../tickets/taskLanes";

const KNOWN = TASK_LANE_KEYS;
const FALLBACK_STATUS = "backlog";

import type { BoardAction, BoardReply } from "./worldPlaceProtocol";

/** The project id is supplied by the selected World place; task actions resolve within that project. */
export async function projectBoard(ctx: vscode.ExtensionContext, projectId: number, input: BoardAction & { stillOpen(): boolean }): Promise<BoardReply> {
  let tasks = await listTasks(ctx.secrets, projectId, input.refresh === true);
  const requireBoard = () => {
    if (!input.stillOpen()) throw new Error(vscode.l10n.t("No project is selected."));
  };
  requireBoard();
  if (input.action) {
    const task = tasks.find(item => item.id === input.taskId);
    if (!task) throw new Error(vscode.l10n.t("Task not found."));
    if (input.action === "move" && input.status && KNOWN.has(input.status)) {
      await updateTaskStatus(ctx.secrets, task.id, input.status);
      invalidateTasks(projectId);
    } else if (input.action === "open" || input.action === "run") {
      await vscode.commands.executeCommand(input.action === "run" ? "builderforce.runTask" : "builderforce.startTaskSession", { kind: "task", task });
    }
    requireBoard();
    tasks = await listTasks(ctx.secrets, projectId, true);
  }
  return { hideDone: DEFAULT_HIDE_DONE, columns: TASK_LANES.map(lane => ({ ...lane, label: vscode.l10n.t(lane.label) })), tasks: tasks.map(toCard) };
}

function toCard(t: BfTask): BoardReply["tasks"][number] {
  const status = t.status && KNOWN.has(t.status) ? t.status : FALLBACK_STATUS;
  return {
    id: t.id,
    key: t.key,
    title: t.title,
    status,
    priority: t.priority,
    assignee: t.assignedUserId ?? undefined,
  };
}
