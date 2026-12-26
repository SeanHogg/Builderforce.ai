/** The native chat says an on-device failure in the sentence the webview's banner shows, in the reader's language. */
import { expect, it, vi } from "vitest";

vi.mock("vscode", () => ({ l10n: { t: (message: string) => `translated ${message}` } }));
vi.mock("../gateway/gateway", () => ({ getWebBaseUrl: () => "https://web.example" }));
vi.mock("../models/downloadModelAction", () => ({ downloadModelMessage: () => "download" }));
vi.mock("../models/noLocalModelPrompt", () => ({ noLocalModelMessage: () => "no model" }));

import { LOCAL_ENGINE_FAILURE_CODES, chatErrorAction } from "@seanhogg/builderforce-brain-embedded/chatError";
import { formatChatErrorVerdict } from "./upgradeAction";

it.each(LOCAL_ENGINE_FAILURE_CODES)("regression: %s is told in a translated sentence, never as its code", (code) => {
  const raw = `${code}: detail`;
  const said = formatChatErrorVerdict(raw, chatErrorAction(raw));
  expect(said).toMatch(/^(translated )+[A-Z]/);
  expect(said).not.toContain(code);
});

it("regression: a reason of the model list is followed by what to do next", () => {
  const raw = "gpu_buffer_limit: detail";
  expect(formatChatErrorVerdict(raw, chatErrorAction(raw))).toBe("translated translated Needs larger GPU buffers than this device allows. Pick another model.");
});

it("regression: a template's refusal is told with the reason it gives", () => {
  const raw = "prompt_refused: roles must alternate";
  expect(formatChatErrorVerdict(raw, chatErrorAction(raw))).toMatch(/^translated This model can't accept this conversation\..* \(roles must alternate\)$/);
});

it("any other failure keeps its own words", () => {
  expect(formatChatErrorVerdict("Upstream exploded", chatErrorAction("Upstream exploded"))).toBe("Upstream exploded");
});
