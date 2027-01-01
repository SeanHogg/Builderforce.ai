/**
 * What can be done to a row, by the row's `contextValue`. Each id is an extension command handed the row's own element, so a
 * command receives the argument it always received. A row kind not listed here has only its click.
 */
const SESSION = ["builderforce.renameSession", "builderforce.deleteSession"] as const;
const CLOSED_TASK = ["builderforce.startTaskSession", "builderforce.setTaskStatus", "builderforce.archiveTask", "builderforce.deleteTask"] as const;

const ROW_ACTIONS: Readonly<Record<string, readonly string[]>> = {
  builderforceSession: [...SESSION, "builderforce.archiveSession"],
  builderforceArchivedSession: [...SESSION, "builderforce.unarchiveSession"],
  builderforceTask: ["builderforce.runTask", ...CLOSED_TASK, "builderforce.convertTaskType"],
  builderforceClosedTask: CLOSED_TASK,
  builderforceArchivedTask: ["builderforce.startTaskSession", "builderforce.unarchiveTask", "builderforce.deleteTask"],
  bfMeeting: ["builderforce.joinMeetingNative", "builderforce.joinMeetingBrowser"],
  builderforceDiagnostic: ["builderforce.runDiagnostic", "builderforce.openDiagnosticReport"],
  "localWork.project": ["builderforce.localWork.createTicket"],
  "localWork.ticket": ["builderforce.localWork.openChat", "builderforce.localWork.setStatus", "builderforce.localWork.archive"],
};

export function rowActions(contextValue: string | undefined): readonly string[] {
  return contextValue !== undefined && Object.hasOwn(ROW_ACTIONS, contextValue) ? ROW_ACTIONS[contextValue]! : [];
}

/** The product's name in front of a palette title: noise on a button inside the product. */
const PALETTE_PREFIX = /^BuilderForce\s*[:：]\s*/;

/** A command's title in the editor's language, as the installed manifest carries it (a string, or `{ value }` in newer editors). */
export function commandTitles(manifest: unknown): (command: string) => string {
  const commands = (manifest as { contributes?: { commands?: Array<{ command: string; title: string | { value: string } }> } }).contributes?.commands ?? [];
  const titles = new Map(commands.map(({ command, title }) => [command, (typeof title === "string" ? title : title.value).replace(PALETTE_PREFIX, "")]));
  return (command) => titles.get(command) ?? command;
}
