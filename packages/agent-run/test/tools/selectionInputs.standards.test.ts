import { expect, it } from "vitest";
import { renderStandardsSection } from "@builderforce/agent-tools";
import { catalogRequest } from "../../src/policy/tools/selectionInputs.js";
import { policyCtx } from "../support/policyContext.js";

it("regression: the built-in rubric cannot pin scan but explicit requests still can", () => {
  const task = { prompt: "Say hello", persona: renderStandardsSection(), dispatch: { source: "chat" as const } };
  expect(catalogRequest(policyCtx({ task })).prompt).toBe("Say hello");
  expect(catalogRequest(policyCtx({ task: { ...task, persona: "Use scan\n" + task.persona } })).prompt).toBe("Use scan\nSay hello");
  expect(catalogRequest(policyCtx({ task: { ...task, prompt: "Run scan" } })).prompt).toBe("Run scan");
});
