/**
 * Re-run a project's hosting strategy against whatever is in the canvas now.
 *
 * Every write that changes what the backend DOES calls this — a handler saved or
 * deleted through the authoring API, a server conversion applied — so the generated
 * artefacts (the declarative endpoint map, the `github-worker` Worker source) are
 * never a snapshot of an older set of handlers. Editing a handler and having the
 * Worker still ship the previous one is the exact drift the declarative strategy was
 * designed to avoid; the other strategy has to be kept honest by hand, and this is
 * that hand.
 */

import type { Env } from '../../env';
import type { DbHandle as Db } from '../shared/dbHandle';
import { BUILTIN_CONNECTORS } from '../connectors/defaults';
import { listProjectSecrets } from '../secrets/projectSecrets';
import { loadHandlers, materializeBackend } from './index';
import { verifySecretNameFor } from './webhookVerification';

type HandlerSpecs = Awaited<ReturnType<typeof loadHandlers>>['specs'];

/**
 * Secret names the project's OWN handlers require, derived from what they actually
 * declare rather than from a stored list. A handler switched from `twilio` to `none`
 * should stop demanding a token immediately, and a list that had to be maintained
 * separately would keep asking for it forever.
 */
export function requiredSecretsFor(handlers: HandlerSpecs): string[] {
  const names = new Set<string>();
  for (const h of handlers) {
    const secret = verifySecretNameFor(h);
    if (secret) names.add(secret);
  }
  return [...names];
}

/** Connector manifests the handlers reference — needed by the Worker generator. */
function connectorsFor(handlers: HandlerSpecs) {
  const keys = new Set<string>();
  for (const h of handlers) for (const s of h.steps) if (s.kind === 'connector') keys.add(s.connector);
  return [...keys].map((k) => BUILTIN_CONNECTORS.get(k)).filter((m): m is NonNullable<typeof m> => !!m);
}

export async function regenerateBackend(
  db: Db,
  env: Env & { UPLOADS?: R2Bucket },
  tenantId: number,
  project: { id: number; name: string },
) {
  if (!env.UPLOADS) return null;
  const { specs } = await loadHandlers(env.UPLOADS, project.id);
  const secrets = await listProjectSecrets(db, tenantId, project.id);
  return materializeBackend({
    db,
    env,
    bucket: env.UPLOADS,
    tenantId,
    projectId: project.id,
    projectName: project.name,
    connectors: connectorsFor(specs),
    secretNames: secrets.map((s) => s.name),
    requiredSecretNames: requiredSecretsFor(specs),
  });
}
