import * as vscode from "vscode";
import type { ContentBlock } from "@agentclientprotocol/sdk";
import { hostLog } from "../host/hostLog";

/** The person's words plus each `#file` / `#selection` reference as a resource link (every ACP agent must accept those). */
export function chatPromptBlocks(prompt: string, references: readonly vscode.ChatPromptReference[]): ContentBlock[] {
  const blocks: ContentBlock[] = [{ type: "text", text: prompt }];
  for (const ref of references) {
    const uri = ref.value instanceof vscode.Uri ? ref.value : ref.value instanceof vscode.Location ? ref.value.uri : undefined;
    if (uri) blocks.push({ type: "resource_link", uri: uri.toString(), name: vscode.workspace.asRelativePath(uri) });
    else if (typeof ref.value === "string") blocks.push({ type: "text", text: ref.value });
    else hostLog(`[acp runtime] reference ${ref.id} has no URI or text; it was not sent to the runtime`);
  }
  return blocks;
}
