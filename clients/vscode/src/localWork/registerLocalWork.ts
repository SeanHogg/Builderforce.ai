/**
 * Registers the local work tree (`builderforce.localWork`) and its commands (G05 UI) on the
 * activation path. Every action writes the LOCAL store through `LocalWorkRepository`, so
 * create, set status, archive and open-chat all work with the platform denied; a granted sync
 * pass carries them to the platform.
 */

import * as vscode from "vscode";
import { LOCAL_TICKET_STATUSES } from "@builderforce/local-first";
import { removeLocalChat } from "../chat/chatRemoval";
import { surfaceError } from "../diagnostics/errorReporter";
import { localBrainApplication } from "../localFirst/localFirstStore";
import { createLocalWorkRepository } from "./localWorkRepository";
import { openWorkspace } from "../workspace/openWorkspace";
import { boundChatOf, type LocalWorkNode } from "./localWorkModel";
import { LocalWorkTreeProvider, ticketStatusText } from "./localWorkTreeProvider";
import { messageOf } from "../shared/messageOf";
import { promptForProjectName } from "../projects/createProjectInteractive";
import { presentRecordSyncStatus } from "../sync/syncStatusPresenter";

export const LOCAL_WORK_VIEW = "builderforce.localWork";
const CREATE_TICKET = "builderforce.localWork.createTicket";
const CREATE_LINKED_TICKET = "builderforce.localWork.createLinkedTicket";
const READ_TICKET = "builderforce.localWork.readTicket";
const SET_STATUS = "builderforce.localWork.setStatus";
const ARCHIVE = "builderforce.localWork.archive";
const OPEN_CHAT = "builderforce.localWork.openChat";
const REFRESH = "builderforce.localWork.refresh";

/**
 * @param chatClosed told when a local chat this module deleted is gone (the run host releases what it kept for the chat's owners:
 *   `BrainRunHost.chatClosed`), as the Sessions tree's delete and archive tell it.
 */
export function registerLocalWork(context: vscode.ExtensionContext, chatClosed?: (localChatId: number) => void): void {
  const app = localBrainApplication(context);
  const repo = createLocalWorkRepository({ store: app.store, deviceId: app.deviceId });
  const provider = new LocalWorkTreeProvider(app.store, repo, () => app.durableStore.view());

  const guarded = (operation: string, failure: string, run: (node?: LocalWorkNode) => Promise<void>) =>
    async (node?: LocalWorkNode): Promise<void> => {
      try {
        await run(node);
      } catch (error) {
        surfaceError(error, `command:${operation}`, `${failure}: ${messageOf(error)}`);
      }
    };

  /** The project a new ticket goes under: the node's, else a pick; the first project is made on the spot. */
  async function projectForNewTicket(node: LocalWorkNode | undefined): Promise<string | undefined> {
    if (node?.kind === "project") return node.id;
    const projects = await repo.listProjects();
    if (projects.length === 0) {
      const name = await promptForProjectName(vscode.l10n.t("Create a local project"));
      return name ? (await repo.createProject({ name })).id : undefined;
    }
    if (projects.length === 1) return projects[0]!.id;
    const picked = await vscode.window.showQuickPick(
      projects.map((project) => ({ label: project.payload.name, id: project.id })),
      { title: vscode.l10n.t("Which project is the ticket for?") },
    );
    return picked?.id;
  }

  context.subscriptions.push(
    provider,
    vscode.window.createTreeView(LOCAL_WORK_VIEW, { treeDataProvider: provider, showCollapseAll: true }),
    vscode.commands.registerCommand(REFRESH, () => provider.refresh()),
    // Programmatic local work commands use the same persistence and presenter as the tree.
    vscode.commands.registerCommand(CREATE_LINKED_TICKET, async (input: unknown) => {
      if (!input || typeof input !== "object") throw new Error("local_work_input_required");
      const args = input as { projectId?: unknown; projectName?: unknown; title?: unknown };
      const title = typeof args.title === "string" ? args.title.trim() : "";
      if (!title) throw new Error("ticket_title_required");
      const project = typeof args.projectId === "string" && args.projectId
        ? await repo.getProject(args.projectId)
        : await repo.createProject({ name: typeof args.projectName === "string" ? args.projectName : "" });
      if (!project) throw new Error("project_not_found");

      const chat = await app.persistence.createChat({ title });
      try {
        const chatId = await app.identity.clientIdFor(chat.id);
        if (!chatId) throw new Error("local_chat_missing");
        const ticket = await repo.createTicket({ projectId: project.id, title, chatClientId: chatId });
        return { ticketId: ticket.id, chatId };
      } catch (error) {
        // The ONE removal sequence (stop the chat's runs, then delete); the ticket's own error is the one the caller sees.
        try {
          await removeLocalChat("delete", chat.id, {
            runHost: chatClosed ? { chatClosed } : undefined,
            persistence: app.persistence,
            notifyChatDeleted: () => undefined, // a chat no panel has shown yet
          });
        } catch (cleanupError) {
          surfaceError(cleanupError, "command:localWork.createLinkedTicket.cleanup", vscode.l10n.t("Could not remove the chat made for the failed ticket: {0}", messageOf(cleanupError)));
        }
        throw error;
      }
    }),
    vscode.commands.registerCommand(READ_TICKET, async (ticketId: unknown) => {
      if (typeof ticketId !== "string") throw new Error("ticket_id_required");
      const facts = await app.durableStore.view();
      const ticket = facts.records.find((row) => row.entityType === "ticket" && row.id === ticketId && !row.deletedAt);
      if (!ticket) return undefined;
      return {
        ticketId,
        chatId: boundChatOf(facts, ticketId)?.chatClientId ?? "",
        status: presentRecordSyncStatus(facts, ticket),
      };
    }),
    vscode.commands.registerCommand(CREATE_TICKET, guarded("localWork.createTicket", vscode.l10n.t("Could not create the ticket"), async (node) => {
      const projectId = await projectForNewTicket(node);
      if (!projectId) return;
      const title = await vscode.window.showInputBox({
        title: vscode.l10n.t("New local ticket"),
        prompt: vscode.l10n.t("What needs doing?"),
        validateInput: (value) => (value.trim() ? undefined : vscode.l10n.t("A title is required")),
      });
      if (!title?.trim()) return;
      await repo.createTicket({ projectId, title });
    })),
    vscode.commands.registerCommand(SET_STATUS, guarded("localWork.setStatus", vscode.l10n.t("Could not change the status"), async (node) => {
      if (node?.kind !== "ticket") return;
      const status = await vscode.window.showQuickPick(
        LOCAL_TICKET_STATUSES.map((value) => ({
          label: ticketStatusText(value),
          value,
          description: value === node.workStatus ? vscode.l10n.t("current") : undefined,
        })),
        { title: vscode.l10n.t("Set ticket status") },
      );
      if (status) await repo.changeTicketStatus(node.id, status.value);
    })),
    vscode.commands.registerCommand(ARCHIVE, guarded("localWork.archive", vscode.l10n.t("Could not archive the ticket"), async (node) => {
      if (node?.kind === "ticket") await repo.setTicketArchived(node.id, true);
    })),
    vscode.commands.registerCommand(OPEN_CHAT, guarded("localWork.openChat", vscode.l10n.t("Could not open the chat"), async (node) => {
      if (node?.kind !== "ticket") return;
      const chat = boundChatOf(await app.durableStore.view(), node.id);
      if (!chat) {
        void vscode.window.showInformationMessage(vscode.l10n.t("This ticket is not tied to a chat on this device."));
        return;
      }
      await openWorkspace(context, { kind: "focus", chatId: chat.localChatId });
    })),
  );
}
