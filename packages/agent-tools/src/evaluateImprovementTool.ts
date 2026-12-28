import { evaluateImprovement, MAX_IMPROVEMENT_SAMPLES } from "@builderforce/code/measure";
import { defineTool } from "./tool.js";

/** One measurement side: an observed value, or the samples of a noisy timing (compared by their p50). */
const measurement = {
  anyOf: [
    { type: "number", minimum: 0 },
    { type: "array", minItems: 1, maxItems: MAX_IMPROVEMENT_SAMPLES, items: { type: "number", minimum: 0 } },
  ],
};

export const evaluateImprovementTool = defineTool({
  name: "evaluate_improvement",
  workspace: { batch: 'input' },
  description: "Compare measured counts or timings from the same scope. Lower is better. A value may be one observation or a list of repeated samples, compared by their median (p50). A regression or missed target requires another authorized repair and measurement within the remaining budget. Supply observed values only. This tool cannot edit files or certify a run.",
  parameters: {
    type: "object", required: ["metrics", "remaining"],
    properties: {
      remaining: { type: "integer", minimum: 0 },
      metrics: { type: "array", maxItems: 100, items: {
        type: "object", required: ["name", "before", "after"],
        properties: {
          name: { type: "string" }, before: measurement, after: measurement,
          target: { type: "number", description: "Maximum acceptable value. Defaults to before (its p50 for samples)." },
        },
      } },
    },
  },
  async execute({ metrics, remaining }) {
    if (!Array.isArray(metrics) || typeof remaining !== "number") {
      throw new Error("Expected up to 100 metrics and a remaining repair budget");
    }
    return { data: evaluateImprovement(metrics, remaining) };
  },
});
