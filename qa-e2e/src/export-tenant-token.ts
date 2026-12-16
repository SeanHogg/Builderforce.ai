/**
 * Exports the QA account's workspace token to later GitHub Actions steps as BF_EDITOR_KEY.
 *
 * The pipeline bench's record/live mode (.github/workflows/pipeline-bench.yml) calls the gateway, which accepts a
 * tenant-scoped web JWT as its bearer. Rather than keep a separate editor-key secret, CI signs in with the existing QA
 * account (BF_QA_EMAIL / BF_QA_PASSWORD) through bf.ts `login()` — the ONE sign-in path — and hands its 1 h workspace
 * token to the bench. The token is masked before it is written and is never printed; it only ever lands in $GITHUB_ENV
 * (.github/scripts/github-env.mjs `exportMaskedEnv`).
 */

import { exportMaskedEnv } from '../../.github/scripts/github-env.mjs';
import { login } from './bf';

try {
  const githubEnv = process.env.GITHUB_ENV;
  if (!githubEnv) {
    throw new Error('GITHUB_ENV is not set: bench:token only runs inside GitHub Actions.');
  }
  const { tenantToken } = await login();
  exportMaskedEnv('BF_EDITOR_KEY', tenantToken, { envPath: githubEnv, write: (s) => process.stdout.write(s) });
} catch (error) {
  process.stderr.write(`bench:token failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
