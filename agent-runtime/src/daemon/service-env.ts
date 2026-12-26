import os from "node:os";
import path from "node:path";
import { resolveStateDir as resolveConfigStateDir } from "../config/paths.js";
import { VERSION } from "../version.js";
import {
  GATEWAY_SERVICE_KIND,
  GATEWAY_SERVICE_MARKER,
  resolveGatewayLaunchAgentLabel,
  resolveGatewaySystemdServiceName,
  NODE_SERVICE_KIND,
  NODE_SERVICE_MARKER,
  NODE_WINDOWS_TASK_SCRIPT_NAME,
  resolveNodeLaunchAgentLabel,
  resolveNodeSystemdServiceName,
  resolveNodeWindowsTaskName,
} from "./constants.js";

export type MinimalServicePathOptions = {
  platform?: NodeJS.Platform;
  extraDirs?: string[];
  home?: string;
  env?: Record<string, string | undefined>;
};

type BuildServicePathOptions = MinimalServicePathOptions & {
  env?: Record<string, string | undefined>;
};

function addNonEmptyDir(dirs: string[], dir: string | undefined): void {
  if (dir) {
    dirs.push(dir);
  }
}

function appendSubdir(base: string | undefined, subdir: string): string | undefined {
  if (!base) {
    return undefined;
  }
  return base.endsWith(`/${subdir}`) ? base : path.posix.join(base, subdir);
}

function addCommonUserBinDirs(dirs: string[], home: string): void {
  dirs.push(`${home}/.local/bin`);
  dirs.push(`${home}/.npm-global/bin`);
  dirs.push(`${home}/bin`);
  dirs.push(`${home}/.volta/bin`);
  dirs.push(`${home}/.asdf/shims`);
  dirs.push(`${home}/.bun/bin`);
}

function resolveSystemPathDirs(platform: NodeJS.Platform): string[] {
  if (platform === "darwin") {
    return ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];
  }
  if (platform === "linux") {
    return ["/usr/local/bin", "/usr/bin", "/bin"];
  }
  return [];
}

type VersionManagerLayout = {
  /** Bin directory below NVM_DIR; unset when NVM_DIR itself goes on the PATH. */
  nvmSubdir?: string;
  /** Bin directory below FNM_DIR. */
  fnmSubdir: string;
  /** Default install locations of version managers, relative to the home directory. */
  homeDirs: string[];
};

const VERSION_MANAGER_LAYOUTS: Partial<Record<NodeJS.Platform, VersionManagerLayout>> = {
  darwin: {
    // nvm has no stable default path on macOS: it relies on NVM_DIR and the user's shell config.
    fnmSubdir: "aliases/default/bin",
    homeDirs: [
      "Library/Application Support/fnm/aliases/default/bin", // fnm default
      ".fnm/aliases/default/bin", // fnm if customized to ~/.fnm
      "Library/pnpm", // pnpm default
      ".local/share/pnpm", // pnpm XDG fallback
    ],
  },
  linux: {
    nvmSubdir: "current/bin",
    fnmSubdir: "current/bin",
    homeDirs: [
      ".nvm/current/bin", // nvm with current symlink
      ".fnm/current/bin", // fnm
      ".local/share/pnpm", // pnpm global bin
    ],
  },
};

/**
 * Common user bin directories of a platform: where npm global installs and node version managers
 * typically place binaries. Env-configured roots come before the defaults.
 */
function resolveUserBinDirs(
  platform: NodeJS.Platform,
  home: string | undefined,
  env?: Record<string, string | undefined>,
): string[] {
  const layout = VERSION_MANAGER_LAYOUTS[platform];
  if (!home || !layout) {
    return [];
  }

  const dirs: string[] = [];
  // pnpm: binary is directly in PNPM_HOME (not in bin subdirectory)
  addNonEmptyDir(dirs, env?.PNPM_HOME);
  addNonEmptyDir(dirs, appendSubdir(env?.NPM_CONFIG_PREFIX, "bin"));
  addNonEmptyDir(dirs, appendSubdir(env?.BUN_INSTALL, "bin"));
  addNonEmptyDir(dirs, appendSubdir(env?.VOLTA_HOME, "bin"));
  addNonEmptyDir(dirs, appendSubdir(env?.ASDF_DATA_DIR, "shims"));
  addNonEmptyDir(
    dirs,
    layout.nvmSubdir ? appendSubdir(env?.NVM_DIR, layout.nvmSubdir) : env?.NVM_DIR,
  );
  addNonEmptyDir(dirs, appendSubdir(env?.FNM_DIR, layout.fnmSubdir));

  addCommonUserBinDirs(dirs, home);
  dirs.push(...layout.homeDirs.map((dir) => `${home}/${dir}`));
  return dirs;
}

export function getMinimalServicePathParts(options: MinimalServicePathOptions = {}): string[] {
  const platform = options.platform ?? process.platform;
  if (platform === "win32") {
    return [];
  }

  const parts: string[] = [];
  const extraDirs = options.extraDirs ?? [];
  const systemDirs = resolveSystemPathDirs(platform);

  // Add user bin directories for version managers (npm global, nvm, fnm, volta, etc.)
  const userDirs = resolveUserBinDirs(platform, options.home, options.env);

  const add = (dir: string) => {
    if (!dir) {
      return;
    }
    if (!parts.includes(dir)) {
      parts.push(dir);
    }
  };

  for (const dir of extraDirs) {
    add(dir);
  }
  // User dirs first so user-installed binaries take precedence
  for (const dir of userDirs) {
    add(dir);
  }
  for (const dir of systemDirs) {
    add(dir);
  }

  return parts;
}

export function getMinimalServicePathPartsFromEnv(options: BuildServicePathOptions = {}): string[] {
  const env = options.env ?? process.env;
  return getMinimalServicePathParts({
    ...options,
    home: options.home ?? env.HOME,
    env,
  });
}

export function buildMinimalServicePath(options: BuildServicePathOptions = {}): string {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  if (platform === "win32") {
    return env.PATH ?? "";
  }

  return getMinimalServicePathPartsFromEnv({ ...options, env }).join(path.posix.delimiter);
}

export function buildServiceEnvironment(params: {
  env: Record<string, string | undefined>;
  port: number;
  token?: string;
  launchdLabel?: string;
}): Record<string, string | undefined> {
  const { env, port, token, launchdLabel } = params;
  const profile = env.BUILDERFORCE_AGENTS_PROFILE;
  const resolvedLaunchdLabel =
    launchdLabel ||
    (process.platform === "darwin" ? resolveGatewayLaunchAgentLabel(profile) : undefined);
  const systemdUnit = `${resolveGatewaySystemdServiceName(profile)}.service`;
  // Use same state dir as CLI/config (includes install-path and profile) so daemon uses correct instance
  const stateDir =
    env.BUILDERFORCE_AGENTS_STATE_DIR?.trim() || resolveConfigStateDir(env as NodeJS.ProcessEnv);
  const configPath =
    env.BUILDERFORCE_AGENTS_CONFIG_PATH?.trim() ||
    (stateDir ? path.join(stateDir, "builderforce.json") : undefined);
  // Keep a usable temp directory for supervised services even when the host env omits TMPDIR.
  const tmpDir = env.TMPDIR?.trim() || os.tmpdir();
  return {
    HOME: env.HOME,
    TMPDIR: tmpDir,
    PATH: buildMinimalServicePath({ env }),
    BUILDERFORCE_AGENTS_PROFILE: profile,
    BUILDERFORCE_AGENTS_STATE_DIR: stateDir,
    BUILDERFORCE_AGENTS_CONFIG_PATH: configPath,
    BUILDERFORCE_AGENTS_GATEWAY_PORT: String(port),
    BUILDERFORCE_AGENTS_GATEWAY_TOKEN: token,
    BUILDERFORCE_AGENTS_LAUNCHD_LABEL: resolvedLaunchdLabel,
    BUILDERFORCE_AGENTS_SYSTEMD_UNIT: systemdUnit,
    BUILDERFORCE_AGENTS_SERVICE_MARKER: GATEWAY_SERVICE_MARKER,
    BUILDERFORCE_AGENTS_SERVICE_KIND: GATEWAY_SERVICE_KIND,
    BUILDERFORCE_AGENTS_SERVICE_VERSION: VERSION,
  };
}

export function buildNodeServiceEnvironment(params: {
  env: Record<string, string | undefined>;
}): Record<string, string | undefined> {
  const { env } = params;
  const stateDir = env.BUILDERFORCE_AGENTS_STATE_DIR;
  const configPath = env.BUILDERFORCE_AGENTS_CONFIG_PATH;
  const tmpDir = env.TMPDIR?.trim() || os.tmpdir();
  return {
    HOME: env.HOME,
    TMPDIR: tmpDir,
    PATH: buildMinimalServicePath({ env }),
    BUILDERFORCE_AGENTS_STATE_DIR: stateDir,
    BUILDERFORCE_AGENTS_CONFIG_PATH: configPath,
    BUILDERFORCE_AGENTS_LAUNCHD_LABEL: resolveNodeLaunchAgentLabel(),
    BUILDERFORCE_AGENTS_SYSTEMD_UNIT: resolveNodeSystemdServiceName(),
    BUILDERFORCE_AGENTS_WINDOWS_TASK_NAME: resolveNodeWindowsTaskName(),
    BUILDERFORCE_AGENTS_TASK_SCRIPT_NAME: NODE_WINDOWS_TASK_SCRIPT_NAME,
    BUILDERFORCE_AGENTS_LOG_PREFIX: "node",
    BUILDERFORCE_AGENTS_SERVICE_MARKER: NODE_SERVICE_MARKER,
    BUILDERFORCE_AGENTS_SERVICE_KIND: NODE_SERVICE_KIND,
    BUILDERFORCE_AGENTS_SERVICE_VERSION: VERSION,
  };
}
