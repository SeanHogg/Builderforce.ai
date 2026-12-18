import type { GatewayService } from "../daemon/service.js";
import { formatErrorMessage } from "../infra/errors.js";
import { formatDaemonRuntimeShort } from "./status.format.js";

/**
 * One gateway / node service row, shared by `status` (text + JSON) and `status --all`.
 * A probe that fails is never folded into "not loaded" / "not installed" / no runtime:
 * its reason is kept as "unavailable (<reason>)" so the row says what actually happened.
 */
export type ServiceStatusSummary = {
  label: string;
  /** `null` when the service command could not be read, so installation is unknown. */
  installed: boolean | null;
  loadedText: string;
  runtimeShort: string | null;
  /** Set when the service command could not be read (or the service threw outright). */
  unavailable?: string;
};

const unavailable = (err: unknown) => `unavailable (${formatErrorMessage(err)})`;

export async function readServiceStatusSummary(
  service: GatewayService,
): Promise<ServiceStatusSummary> {
  try {
    return await readServiceProbes(service);
  } catch (err) {
    // A service implementation that throws synchronously: the whole row is unavailable.
    return {
      label: service.label,
      installed: null,
      loadedText: "unknown",
      runtimeShort: null,
      unavailable: unavailable(err),
    };
  }
}

async function readServiceProbes(service: GatewayService): Promise<ServiceStatusSummary> {
  const [loaded, runtime, command] = await Promise.all([
    service.isLoaded({ env: process.env }).then(
      (value): boolean | string => value,
      (err: unknown) => unavailable(err),
    ),
    service.readRuntime(process.env).then(
      (value) => value,
      (err: unknown) => ({ status: "unknown" as const, detail: unavailable(err) }),
    ),
    service.readCommand(process.env).then(
      (value): { installed: boolean; error?: string } => ({ installed: value != null }),
      (err: unknown) => ({ installed: false, error: unavailable(err) }),
    ),
  ]);
  return {
    label: service.label,
    installed: command.error ? null : command.installed,
    loadedText:
      typeof loaded === "string" ? loaded : loaded ? service.loadedText : service.notLoadedText,
    runtimeShort: formatDaemonRuntimeShort(runtime),
    ...(command.error ? { unavailable: command.error } : {}),
  };
}

export function formatServiceStatusValue(summary: ServiceStatusSummary): string {
  if (summary.unavailable) {
    return `${summary.label} ${summary.unavailable}`;
  }
  if (summary.installed === false) {
    return `${summary.label} not installed`;
  }
  const installedPrefix = summary.installed === true ? "installed · " : "";
  const runtime = summary.runtimeShort ? ` · ${summary.runtimeShort}` : "";
  return `${summary.label} ${installedPrefix}${summary.loadedText}${runtime}`;
}
