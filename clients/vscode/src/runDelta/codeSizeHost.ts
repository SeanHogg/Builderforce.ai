/** The VS Code host's {@link CodeSizeAtRun}: git and disk behind the pure start/end steps (`codeSizeAtRun.ts`). */
import * as path from "node:path";
import type { LocalFirstStore } from "@builderforce/local-first";
import { baseCommitOf, gitLine, repositoryIdentityOf } from "../run/runChangeBaseline";
import { createCodeSizeAtRun, type CodeSizeAtRun } from "./codeSizeAtRun";
import { measureHeadCodeSize } from "./codeSizeNodePort";

export function hostCodeSizeAtRun(args: { store: LocalFirstStore; deviceId(): string; log(what: string, error: unknown): void }): CodeSizeAtRun {
  return createCodeSizeAtRun({
    store: args.store,
    deviceId: args.deviceId,
    repositoryRoot: async (folder) => {
      const top = await gitLine(folder, ["rev-parse", "--show-toplevel"]);
      return top ? path.resolve(top) : undefined;
    },
    headOf: baseCommitOf,
    identityOf: repositoryIdentityOf,
    measure: (root) => measureHeadCodeSize(root, (error) => args.log("code size blobs", error)),
    log: args.log,
  });
}
