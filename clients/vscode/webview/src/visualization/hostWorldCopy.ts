import type { AgentWorldCopy } from '@builderforce/knowledge-graph-view';

/** The VS Code chat is this host's chat: the focused chat's lead reads "IN VS CODE CHAT" (mockup M:3707). */
export function hostWorldCopy(copy: AgentWorldCopy): AgentWorldCopy {
  return { ...copy, plateActiveChat: copy.plateVsCodeChat };
}
