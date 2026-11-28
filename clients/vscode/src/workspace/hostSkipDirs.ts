import { WORKSPACE_SKIP_DIRS } from "@seanhogg/builderforce-code/walk";

/** Common walk exclusions plus the editor verifier's scratch tree. */
export const EDITOR_WORKSPACE_SKIP_DIRS: ReadonlySet<string> = new Set([...WORKSPACE_SKIP_DIRS, "bf-verify-fdc"]);
