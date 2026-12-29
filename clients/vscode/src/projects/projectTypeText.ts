import * as vscode from "vscode";

/**
 * The words for the project-type registry (`@builderforce/ide-templates/project-types`). The
 * registry holds KEYS because the package has no i18n; this is the ONE map from a key to the
 * editor's language. Each literal is a `vscode.l10n.t` call so the string is extractable and
 * lives in `l10n/bundle.l10n*.json`. A key the map does not know resolves to itself, which
 * the registry-wording test (`projectTypeActions.test.ts`) fails on, so a new registry entry cannot ship
 * unworded.
 */
const TEXT: Record<string, () => string> = {
  "projectType.roblox.label": () => vscode.l10n.t("Roblox game"),
  "projectType.roblox.description": () => vscode.l10n.t("Build a game in Roblox Studio by describing it."),
  "projectType.movie.label": () => vscode.l10n.t("Movie or video"),
  "projectType.movie.description": () => vscode.l10n.t("Edit clips, audio, and captions on a video timeline."),
  "projectType.aiScratch.label": () => vscode.l10n.t("Start from scratch"),
  "projectType.aiScratch.description": () => vscode.l10n.t("Grow a new model that learns from your project, in the Model Studio."),
  "projectType.aiExisting.label": () => vscode.l10n.t("Improve an existing model"),
  "projectType.aiExisting.description": () => vscode.l10n.t("Pick a local or your own model, then fine-tune it in the Model Studio."),
  "projectType.aiExisting.finetune": () => vscode.l10n.t("Fine-tune in the Model Studio"),
  "projectType.aiOptimization.label": () => vscode.l10n.t("Optimize a model"),
  "projectType.aiOptimization.description": () => vscode.l10n.t("Train a small model on your CPU with BuilderForce Runtime or use Notebook for Qwen. Compare quality and speed. Notebook also measures peak memory."),
  "projectType.aiKnowledgePack.label": () => vscode.l10n.t("Knowledge pack"),
  "projectType.aiKnowledgePack.description": () => vscode.l10n.t("Turn your code and documents into a dataset your model trains on."),
  "projectType.aiKnowledgePack.choice": () => vscode.l10n.t("What do you want to do with the knowledge pack?"),
  "projectType.aiKnowledgePack.create": () => vscode.l10n.t("Create a knowledge pack"),
  "projectType.aiKnowledgePack.load": () => vscode.l10n.t("Load a knowledge pack"),
};

/** The registry keys this map words. */
export const PROJECT_TYPE_TEXT_KEYS: readonly string[] = Object.keys(TEXT);

/** A registry key in the editor's language (the key itself when unknown). */
export function projectTypeText(key: string): string {
  return TEXT[key]?.() ?? key;
}
