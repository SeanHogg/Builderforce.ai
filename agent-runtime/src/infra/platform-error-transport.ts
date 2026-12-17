/**
 * platform-error-transport — forwards ERROR/FATAL log records to the platform's
 * central error store when the operator opted in (`BUILDERFORCE_ERROR_REPORTING=1`).
 *
 * It plugs into the existing log-transport registry, so every `logError` /
 * `logCaughtError(..., "error")` reaches the central service without call-site
 * edits; where the records are stored is decided by the receiving service.
 */
import { registerLogTransport, type LogTransportRecord } from "../logging/file.js";
import { redactSensitiveText } from "../logging/redact.js";
import {
  isPlatformErrorReportingEnabled,
  sendRuntimeErrorReport,
} from "./platform-error-reporter.js";

const FORWARD_LEVELS = new Set(["ERROR", "FATAL"]);
/** Protects the ingest endpoint from an error storm. */
const MAX_REPORTS_PER_MINUTE = 30;
const WINDOW_MS = 60_000;
const DEFAULT_OPERATION = "log";

let inFlight = false;
let unregisterInstalled: (() => void) | null = null;
let windowStart = 0;
let windowCount = 0;

function takeBudget(now: number): boolean {
  if (now - windowStart >= WINDOW_MS) {
    windowStart = now;
    windowCount = 0;
  }
  if (windowCount >= MAX_REPORTS_PER_MINUTE) {
    return false;
  }
  windowCount += 1;
  return true;
}

/** tslog stores positional args under numeric keys; a sub-logger prefix and meta may precede the message. */
function readPositionalArgs(record: LogTransportRecord): unknown[] {
  const args: unknown[] = [];
  for (let i = 0; record[i] !== undefined; i += 1) {
    args.push(record[i]);
  }
  return args;
}

/** Sub-loggers carry their bindings as JSON in `_meta.name`, e.g. `{"subsystem":"discord"}`. */
function readSubsystemFromName(meta: Record<string, unknown> | undefined): string | undefined {
  if (typeof meta?.name !== "string") {
    return undefined;
  }
  try {
    const bindings: unknown = JSON.parse(meta.name);
    return isPlainObject(bindings) && typeof bindings.subsystem === "string"
      ? bindings.subsystem
      : undefined;
  } catch {
    // error-logging: a plain (non-JSON) logger name has no subsystem; fall back to the default.
    return undefined;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Register the forwarding transport (idempotent: a repeat call replaces the
 * previous registration, so errors are never reported twice). Returns the unregister function.
 *
 * @param workspaceDir The workspace whose Builderforce link addresses reports.
 */
export function installPlatformErrorTransport(workspaceDir?: string): () => void {
  unregisterInstalled?.();
  const unregister = registerLogTransport((record) => {
    const { _meta: rawMeta } = record;
    const meta = rawMeta as Record<string, unknown> | undefined;
    const level = typeof meta?.logLevelName === "string" ? meta.logLevelName.toUpperCase() : "";
    if (!FORWARD_LEVELS.has(level) || inFlight || !isPlatformErrorReportingEnabled()) {
      return;
    }
    if (!takeBudget(Date.now())) {
      return;
    }
    const args = readPositionalArgs(record);
    const message = args.findLast((a): a is string => typeof a === "string") ?? "";
    const logMeta = args.find(isPlainObject);
    const operation =
      typeof logMeta?.subsystem === "string"
        ? logMeta.subsystem
        : (readSubsystemFromName(meta) ?? DEFAULT_OPERATION);
    const error = new Error(redactSensitiveText(message));
    if (typeof logMeta?.errorName === "string") {
      error.name = logMeta.errorName;
    }
    error.stack =
      typeof logMeta?.stack === "string" ? redactSensitiveText(logMeta.stack) : undefined;
    // Re-entrancy guard (defence in depth): the reporter logs at debug level only.
    inFlight = true;
    try {
      void sendRuntimeErrorReport(error, {
        operation,
        level: "error",
        workspaceDir: workspaceDir ?? process.cwd(),
      });
    } finally {
      inFlight = false;
    }
  });
  const handle = () => {
    unregister();
    if (unregisterInstalled === handle) {
      unregisterInstalled = null;
    }
  };
  unregisterInstalled = handle;
  return handle;
}
