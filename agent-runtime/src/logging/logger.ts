// Thin import-side-effect-free entry point; the implementation lives in ./file.ts.
export {
  DEFAULT_LOG_DIR,
  DEFAULT_LOG_FILE,
  getChildLogger,
  getLogger,
  getResolvedLoggerSettings,
  isFileLogLevelEnabled,
  onLoggerReset,
  registerLogTransport,
  resetLogger,
  setLoggerOverride,
  toPinoLikeLogger,
} from "./file.js";
export type {
  LogTransport,
  LogTransportRecord,
  LoggerResolvedSettings,
  LoggerSettings,
  PinoLikeLogger,
} from "./file.js";
