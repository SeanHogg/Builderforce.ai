/**
 * traceRecorder/recordedValues.ts — the limits the transform and the runtime must agree on, in ONE place.
 */

/** Most arguments a call records: the transform names at most this many parameters, the runtime reads at most this many. */
export const MAX_RECORDED_ARGS = 12;

/** A recorded value is at most this many characters, on one line. */
export const MAX_VALUE_CHARS = 120;

/** Names whose VALUES are never recorded (parameters, and keys of an object summary). */
export const SENSITIVE_NAME = /pass(?:word)?|secret|token|api[-_]?key|auth|credential|cookie|session|private/i;

/** What a redacted value is recorded as. */
export const REDACTED = '‹redacted›';
