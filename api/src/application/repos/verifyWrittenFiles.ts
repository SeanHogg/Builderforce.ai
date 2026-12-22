/**
 * verifyWrittenFiles — real, in-Worker static validation of an agent's committed
 * changes, so the shell-less durable executor's `run_checks` is an ACTUAL check
 * instead of a no-op confession.
 *
 * Scope is honest and dependency-light:
 *   - JSON/YAML syntax is parsed exactly;
 *   - changed TS/JS is evaluated by source-only, low-false-positive quality rules.
 * Full build / type-check / lint / tests remain CI-on-PR work (and run directly on
 * the long-lived Container surface). Never throws.
 *
 * {@link checkFileContent} is the per-file policy on bytes already in hand — the
 * post-edit check (cost PRD D7) runs it on a `write_file`'s content without a read back.
 */
import { parse as parseYaml } from 'yaml';
import { readRepoFile, type RepoReadContext } from './readRepoContents';
import type { RepoFileReader } from './repoReadMemo';
import { checkFileContent as checkSource, verifyWrittenFiles as verifySources, type VerifyResult } from '@builderforce/agent-run/source-quality';

export { isVerifiablePath, foldVerifyOutcomes, type VerifyResult, type VerifyError } from '@builderforce/agent-run/source-quality';

function validateYaml(content: string): null {
  parseYaml(content);
  return null;
}

export function checkFileContent(path: string, content: string) {
  return checkSource(path, content, validateYaml);
}

export async function verifyWrittenFiles(
  ctx: RepoReadContext,
  paths: Iterable<string>,
  /** How a file is read; defaults to the repo at `ctx`. A caller that reads the same files for
   *  another purpose passes a shared memo (`createRepoReadMemo`) so each is fetched once. */
  read: RepoFileReader = (path) => readRepoFile(ctx, path),
): Promise<VerifyResult> {
  return verifySources(async (path) => {
    const file = await read(path);
    return file.ok && !file.truncated ? file.content : null;
  }, paths, checkFileContent);
}
