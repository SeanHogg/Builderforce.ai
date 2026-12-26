/** The editor's chat has every sentence the shared error banner can say, translated in each bundle. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { DEFAULT_CHAT_ERROR_LABELS } from "@seanhogg/builderforce-brain-ui";

vi.mock("vscode", () => ({ l10n: { t: (message: string) => message } }));

import { inferenceModeLabels } from "./inferenceModeLabels";
import { localModelLabels } from "./localModelLabels";

const FIELDS = [
  "engineCrashed", "engineDetached", "modelKeepsCrashing", "gpuLost", "modelFormatUnsupported", "promptRefused", "localReasonVram", "localReasonArchitecture",
  "localReasonMemory", "gpuMemoryShort", "conversationTooLong", "modelLoadFailed",
  "localReasonWebgpu", "localReasonGpuRefused", "localReasonF16", "localReasonBuffer", "localReasonEngine", "modelCannotRunHere", "engineFailed",
] as const satisfies ReadonlyArray<keyof typeof DEFAULT_CHAT_ERROR_LABELS>;

it.each([".de", ".es", ".fr", ".zh-cn"])("regression: bundle%s translates every engine failure the banner words", (name) => {
  const bundle = JSON.parse(readFileSync(join(__dirname, "..", "..", "l10n", `bundle.l10n${name}.json`), "utf8")) as Record<string, string>;
  const labels = { ...localModelLabels(), ...inferenceModeLabels() };
  for (const field of FIELDS) {
    const english = labels[`app.${field}`]!;
    expect(english, field).toBeTruthy();
    expect(bundle[english], field).toBeTruthy();
    expect(bundle[english], field).not.toBe(english);
  }
});

it("regression: the German sentences address the reader as the rest of the editor does", () => {
  const bundle = JSON.parse(readFileSync(join(__dirname, "..", "..", "l10n", "bundle.l10n.de.json"), "utf8")) as Record<string, string>;
  const labels = { ...localModelLabels(), ...inferenceModeLabels() };
  for (const field of FIELDS) {
    expect(bundle[labels[`app.${field}`]!], field).not.toMatch(/\b(Schließe|Starte|Entferne|Sende|Wähle|versuche|wähle|lade|dein\w*|du)\b/);
  }
});
