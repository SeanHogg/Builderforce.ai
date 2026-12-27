#!/usr/bin/env node
/**
 * Raw browser-storage ratchet.
 *
 * `lib/storage.ts` is THE door to localStorage: it never throws (Safari private
 * mode, sandboxed frames, the server, quota) and returns `null`/`false` where a
 * raw call would have taken the component down. Every remaining direct
 * `localStorage.` / `sessionStorage.` access is one of those crash sites.
 *
 * A ratchet rather than a ban, because 130-odd sites predate the door: the
 * count may only fall. `node scripts/check-raw-storage.mjs --update` re-locks
 * the baseline after a migration.
 */
import { checkOne } from './fileRules.mjs';
checkOne('check:raw-storage');
