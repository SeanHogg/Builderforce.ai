/**
 * The runtime dependencies an ingress-dispatched handler runs with, bound to one
 * project: its LLM step, connector step, collection read/write (`dataWrite`) and
 * entity read. Used by `dispatchIngressRequest` (ingress.ts).
 */

import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { executeConnectorAction } from '../connectors/connectorRuntime';
import { completeForTenant } from '../llm/tenantProxy';
import { readProxyChoice } from '../llm/LlmProxyService';
import { listSiteRecordsForHandler } from '../ide/siteData';
import { readTenantEntities } from './entityRead';
import type { HandlerRuntimeDeps } from './handlerRuntime';
import { siteCollectionWriter } from './siteCollectionWriter';

/**
 * Runtime dependencies bound to one project.
 *
 * The connector step runs as `actorKind: 'agent'` against the TENANT's
 * connections — a project backend is acting on the tenant's behalf, and reusing
 * `executeConnectorAction` means the SSRF guard, credential decryption, redaction
 * and call log all apply to a webhook-driven call exactly as they do to an agent's.
 *
 * The `read` dependency is what makes the site's datastore two-way. `siteData`
 * deliberately exposes NO public read endpoint — a collection is write-only from
 * the internet, because a signup form that anyone can enumerate is a leak. A
 * handler is not the internet: it runs server-side, its output is shaped by a
 * spec the tenant wrote, and it is the intended way to build a page out of
 * collected data.
 */
export function ingressRuntimeDeps(env: Env, db: Db, tenantId: number, projectId: number, request?: Request): HandlerRuntimeDeps {
  return {
    async llm(args) {
      const result = await completeForTenant(
        env,
        tenantId,
        {
          messages: [
            ...(args.system ? [{ role: 'system' as const, content: args.system }] : []),
            { role: 'user' as const, content: args.prompt },
          ],
          temperature: args.temperature ?? 0.4,
          max_tokens: args.maxTokens ?? 400,
          useCase: 'project_backend_handler',
        },
        { meterUseCase: 'project_backend_handler' },
      );
      if (result.response.status >= 400) return '';
      return (await readProxyChoice(result)).content;
    },

    callConnector(args) {
      return executeConnectorAction({
        db,
        env,
        tenantId,
        connectorKey: args.connector,
        actionKey: args.actionKey,
        input: args.input,
        connectionId: args.connectionId ?? null,
        actorKind: 'agent',
      });
    },

    readCollection(args) {
      return listSiteRecordsForHandler({
        db,
        tenantId,
        projectId,
        collectionName: args.collection,
        limit: args.limit,
        match: args.match,
      });
    },

    /**
     * The tenant's own domain objects. Scoped to `tenantId` from the SITE record
     * the caller already resolved — never from anything the spec or the request
     * could influence, which is what keeps a handler authored inside one tenant
     * from reading another. What a spec may vary is the filter, and only within
     * the `(domain, kind)` pair it declared. See `entityRead.ts`.
     */
    readEntities(args) {
      return readTenantEntities(db, env, tenantId, args);
    },

    // `dataWrite`: the public form endpoint's own write and caps (siteCollectionWriter.ts).
    writeCollection: siteCollectionWriter(env, db, tenantId, projectId, request),
  };
}
