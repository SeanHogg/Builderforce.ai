/** Aliases for run deltas and live views come from the last explicit scan or the root config and its references. */
import { isCodePath, listedModuleResolution, loadModuleAliases, type ModuleResolution } from "@builderforce/agent-tools/knowledge";
import { vscodeKnowledgeFs } from "./knowledgeFs";
import { nestedFolderMatcher, type WorkspaceFolderRef } from "./knowledgeRoots";
import { onAliasConfigChanged } from "./aliasConfigEvents";

interface ModulesRoot { rootId: string; rootPath: string; title: string }
interface ModuleState { rootPath: string; files?: ReadonlySet<string>; modules?: Promise<ModuleResolution> }
const held = new Map<string, ModuleState>();

/** Only names from the explicit plan are retained; config reads and module resolution never initiate a second walk. */
export function rememberModuleFiles(root: ModulesRoot, files: readonly { path: string }[]): void {
  held.set(root.rootId, { rootPath: root.rootPath, files: new Set(files.map(file => file.path)) });
}

export function rootModules(root: ModulesRoot, folders: () => readonly WorkspaceFolderRef[]): Promise<ModuleResolution> {
  let state = held.get(root.rootId);
  if (!state || state.rootPath !== root.rootPath) {
    state = { rootPath: root.rootPath };
    held.set(root.rootId, state);
  }
  if (!state.modules) {
    const files = state.files;
    const nested = nestedFolderMatcher(root.rootPath, folders());
    const fs = vscodeKnowledgeFs();
    const read = async (relative: string): Promise<string | undefined> => {
      const path = `${root.rootPath}/${relative}`;
      if (nested(path)) return undefined;
      return new TextDecoder().decode(await fs.readFile(path));
    };
    // Before the first scan, probe only tsconfig/jsconfig at the root (plus their declared references).
    const paths = files ? [...files].filter(isCodePath) : ["tsconfig.json"];
    state.modules = loadModuleAliases(paths, read, files ? { listed: files } : {}).then(aliases =>
      files ? listedModuleResolution(aliases, files) : { aliases });
  }
  return state.modules;
}

onAliasConfigChanged(path => {
  for (const state of held.values()) {
    if (path === state.rootPath || path.startsWith(`${state.rootPath}/`)) state.modules = undefined;
  }
});
