import { createAccountConfigHelpers } from "@seanhogg/builderforce-agents/plugin-sdk/account-id";
import type { MatrixAccountConfig } from "../types.js";

/**
 * An account's own `channels.matrix.accounts` entry, without top-level settings. Pass a normalized
 * account id; mixed-case config keys match too.
 */
export const { resolveAccountConfig: resolveMatrixAccountEntry } =
  createAccountConfigHelpers<MatrixAccountConfig>("matrix", { matchNormalizedKeys: true });
