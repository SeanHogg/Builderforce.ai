import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { duplicateSyntaxPort } from "@builderforce/code/parse/node";
import { analyzePerformance } from "../../agent-tools/src/performance.js";
import type { CliPorts } from "./cli.js";

/** Lightweight entry shared by the standalone command and the full CLI. */
export async function performanceMain(argv: readonly string[], ports: Pick<CliPorts,"readJson"|"cwd"|"log">): Promise<number> {
  try {
    const { values } = parseArgs({ args: [...argv], options: { input: { type: "string" } } });
    const result = await analyzePerformance(values.input === undefined ? {} : ports.readJson(resolve(ports.cwd, values.input)), undefined, duplicateSyntaxPort());
    ports.log(JSON.stringify(result));
    return result.status === "pass" ? 0 : result.status === "fail" ? 1 : 2;
  } catch (error) {
    ports.log(JSON.stringify({ status: "invalid", error: String(error) }));
    return 2;
  }
}
