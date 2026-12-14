/** Editor knowledge chips open the Visualizer. Only its Scan control starts a directory review. */
import * as vscode from "vscode";
import {
  OPEN_KNOWLEDGE_GRAPH_COMMAND, graphShown, type KnowledgeRowsHost,
} from "@builderforce/agent-tools/prefetch";
import { knowledgeRootId } from "./knowledgeRoots";
import { workspaceFolders } from "./knowledgeService";

export function editorKnowledgeRowsHost(): Omit<KnowledgeRowsHost, "openReview"> {
  return {
    rootId() {
      const first = workspaceFolders()[0];
      return first ? knowledgeRootId(first.path) : "workspace";
    },
    async showGraph(rootId, focus) {
      const args = { rootId, focus };
      await vscode.commands.executeCommand(OPEN_KNOWLEDGE_GRAPH_COMMAND, args);
      const text = focus.length > 0
        ? `Opened the knowledge graph of **${rootId}**, focused on ${focus.length} file(s).`
        : `Opened the knowledge graph of **${rootId}**.`;
      return graphShown(text, rootId, focus);
    },
  };
}
