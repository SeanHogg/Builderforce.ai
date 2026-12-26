/** Options shared by every package installer (hook packs, plugins) and their defaults. */

export type InstallLogger = {
  info?: (message: string) => void;
  warn?: (message: string) => void;
};

export type InstallMode = "install" | "update";

export type InstallModeOptions = {
  logger: InstallLogger;
  mode: InstallMode;
  dryRun: boolean;
};

const DEFAULT_INSTALL_TIMEOUT_MS = 120_000;

export function resolveInstallModeOptions(params: Partial<InstallModeOptions>): InstallModeOptions {
  return {
    logger: params.logger ?? {},
    mode: params.mode ?? "install",
    dryRun: params.dryRun ?? false,
  };
}

export function resolveTimedInstallModeOptions(
  params: Partial<InstallModeOptions> & { timeoutMs?: number },
): InstallModeOptions & { timeoutMs: number } {
  return {
    ...resolveInstallModeOptions(params),
    timeoutMs: params.timeoutMs ?? DEFAULT_INSTALL_TIMEOUT_MS,
  };
}
