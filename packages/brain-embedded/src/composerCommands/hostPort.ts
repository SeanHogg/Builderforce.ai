/**
 * The seam between a composer surface (`useComposerCommands` in brain-ui) and whatever runs the commands:
 * the VS Code extension host over its bridge, or the web page's in-page host (`localHost.ts`). Both answer a
 * composer line the same way — acknowledge now with a job id, push the reply when the command settles.
 */
import type { ComposerInputResult, ComposerJobReply } from './reply';

export interface ComposerCommandHostPort {
  /**
   * Ask the host about a composer line. Resolves with its IMMEDIATE answer (not a command, or an acknowledged job);
   * rejects when the host refused the request (no host, bridge error).
   */
  input(req: { text: string; chatId?: number; jobId?: string }): Promise<ComposerInputResult>;
  /** Subscribe to the replies of acknowledged jobs; answers the unsubscribe. */
  onReply(listener: (frame: ComposerJobReply) => void): () => void;
}
