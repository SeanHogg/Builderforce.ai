import { evaluateImprovement } from "@builderforce/code/measure";
import { defineTool } from "./tool.js";

export const evaluateImprovementTool = defineTool({
  name: "evaluate_improvement",
  description: "Compare measured counts or timings from the same scope. Lower is better. A regression or missed target requires another authorized repair and measurement within the remaining budget. Supply observed values only. This tool cannot edit files or certify a run.",
  parameters: {
    type: "object", required: ["metrics", "remaining"],
    properties: {
      remaining: { type: "integer", minimum: 0 },
      metrics: { type: "array", maxItems: 100, items: {
        type: "object", required: ["name", "before", "after"],
        properties: {
          name: { type: "string" }, before: { type: "number" }, after: { type: "number" },
          target: { type: "number", description: "Maximum acceptable value. Defaults to before." },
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
