import type { Plugin } from "esbuild";

export function sharedPackageTsResolve(repoRoot: string): Plugin;
export const jsoncParserEsmResolve: Plugin;
export const memoryMcpPackageVersion: Plugin;
export const TRACE_RECORDER_PLUGINS: string[];
export const LAUNCHER_PLUGINS: string[];
export function nodeBundleResolution(args: { here: string; repoRoot: string; only?: readonly string[] }): {
  alias: Record<string, string>;
  nodePaths: string[];
  plugins: Plugin[];
};
