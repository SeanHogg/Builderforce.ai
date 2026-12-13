/**
 * Removing a LOCAL chat (the Sessions tree's Delete and Archive): the ONE ordered sequence both commands run.
 *
 *  1. stop the chat's runs on the host (`BrainRunHost.chatClosed`) - first, so a run still writing cannot recreate or outlive the row
 *     that persistence is about to delete, and a chat that never spawned is stopped too;
 *  2. persist the delete / archive;
 *  3. tell the panels (only one showing THIS chat leaves it; every other one just re-reads its list).
 */

/** What the removal needs from the run host. */
export interface ChatRemovalRunHost {
  chatClosed(chatId: number): void;
}

export interface ChatRemovalPorts {
  /** Absent when no run host is active (nothing to stop). */
  runHost?: ChatRemovalRunHost | undefined;
  persistence: {
    deleteChat(chatId: number): Promise<unknown>;
    archiveChat(chatId: number): Promise<unknown>;
  };
  notifyChatDeleted(chatId: number): void;
}

/** Stop the chat's runs, persist its delete or archive, then notify the panels - in that order. */
export async function removeLocalChat(kind: "delete" | "archive", localChatId: number, ports: ChatRemovalPorts): Promise<void> {
  ports.runHost?.chatClosed(localChatId);
  if (kind === "delete") await ports.persistence.deleteChat(localChatId);
  else await ports.persistence.archiveChat(localChatId);
  ports.notifyChatDeleted(localChatId);
}
