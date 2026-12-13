/**
 * scanConstants.ts - the two constants every line scanner shares, in a LEAF module (it imports nothing). They used to live in
 * `callScan.ts`, which imports `codeMask` -> `symbols` -> `callbackOwners` -> `callScan`: a cycle that threw "Cannot access 'ID' before
 * initialization" whenever `callbackOwners` was the first of the four to load in native ESM.
 */

/** A JS identifier, as a regular-expression source. */
export const ID = "[A-Za-z_$][\\w$]*";

/** A line longer than this is never scanned for calls, renders or callback owners (a minified bundle, a data blob). */
export const MAX_SCANNED_LINE = 2048;
