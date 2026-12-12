import * as path from "node:path";

/** The project folder as the person sees it: relative to the scanned workspace folder; the folder itself by its own name. */
export function projectLabel(workspace: string, project: string): string {
  return path.relative(workspace, project).split(path.sep).join("/") || path.basename(workspace) || ".";
}
