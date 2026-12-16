/**
 * The fixed-unit figure the host's diagnostic log lines use ("heapUsed=812.4MB"): always MB, one decimal, no space, so a
 * grep or a dashboard reads the same unit on every line. Not for prose a person reads: that is formatBytes
 * (@builderforce/format-bytes).
 */
export const telemetryMb = (bytes: number): string => `${(bytes / 1048576).toFixed(1)}MB`;
