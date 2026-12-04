/**
 * The capabilities the code dossier adds to the editor's local provider (`localCapabilities.ts`): `knowledge.dossier` for
 * `code_dossier` and `visualizer.view` for `visualizer_show`. Built only for a call whose tool requires them, so every other
 * tool call costs nothing here.
 */

import type { Capability, DossierCapability, VisualizerViewCapability } from "@builderforce/agent-tools";
import { dossierCapabilityFor } from "./dossierHost";
import { visualizerCapabilityFor } from "./visualizerViewHost";

export interface KnowledgeToolCaps {
  dossier?: DossierCapability;
  visualizer?: VisualizerViewCapability;
}

export function knowledgeToolCaps(requires: readonly Capability[], root: string): KnowledgeToolCaps {
  return {
    ...(requires.includes("knowledge.dossier") ? { dossier: dossierCapabilityFor(root) } : {}),
    ...(requires.includes("visualizer.view") ? { visualizer: visualizerCapabilityFor(root) } : {}),
  };
}
