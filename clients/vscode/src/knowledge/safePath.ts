/**
 * The ONE test for "a root-relative name with no way out", shared by the fix flow's file
 * operations, the root-id resolver and the symbols read. It lives in agent-tools
 * (`packKeyGuard.ts`) since the portable pack's admission and the server's pack validation ask it too.
 */

export { isSafeRelative } from "@builderforce/agent-tools/knowledge";
