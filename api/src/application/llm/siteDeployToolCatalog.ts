import { siteDeployToolCatalog as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * The SITE DEPLOY tools — publish a built app, list releases, roll back, read deploy runs —
 * spread into `builtinMcpService`'s `CATALOG` (UP-G009 deploy slice).
 *
 * ── THE GAP THIS CLOSES ──────────────────────────────────────────────────────────
 * The Web IDE, Canvas and Studio publish to `xxx.builderforce.ai` and roll back through the
 * UI. An external agent (MCP/REST) could do none of it, so the idea-to-deploy path stopped at
 * "built" for every non-UI modality.
 *
 * ── REPLAY, DON'T RE-IMPLEMENT ───────────────────────────────────────────────────
 * Every tool replays the real `/api/ide/projects/:id/...` route, so the route stays the single
 * source of truth for tenant ownership, `requireRole(DEVELOPER)`, the storage 503, and the
 * subdomain 409. Publishing is multipart: `buildPublishForm` validates the assets and the
 * route reads them with `assetsFromFormData`.
 *
 * ── PEOPLE ONLY WRITE TO A LIVE SITE ─────────────────────────────────────────────
 * Publish, restore and redeploy change what visitors see. As with DEP-G003, an agent identity
 * hands off to the Approval desk rather than pushing live itself.
 */
import { replayRoute, type BuiltinCtx, type BuiltinTool } from './builtinToolContext';
import { idArg } from './builtinToolIds';
import { base64ToBytes } from '../../domain/shared/bytes';
import { type Json } from './builtinToolSchema';

export const MAX_PUBLISH_ASSETS = 1000;
export const MAX_PUBLISH_BYTES = 20 * 1024 * 1024;
const MAX_PATH_LENGTH = 512;
const VERSION_TOKEN = /^[A-Za-z0-9_-]{1,64}$/;
const COMMIT_SHA = /^[0-9a-f]{7,40}$/i;

const AGENT_HANDOFF_MESSAGE = 'Publishing changes a live site and needs a person. Hand off to the Approval desk.';

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function refuseAgent(ctx: BuiltinCtx): void {
  if (ctx.agentRef) throw new Error(AGENT_HANDOFF_MESSAGE);
}

function versionTokenArg(v: unknown): string {
  const token = str(v);
  if (!VERSION_TOKEN.test(token)) throw new Error('versionToken is invalid');
  return token;
}

function shaArg(v: unknown): string {
  const sha = str(v);
  if (!COMMIT_SHA.test(sha)) throw new Error('sha must be a 7-40 character commit hash');
  return sha;
}

/** A dist-relative asset path: no leading `/`, no `\`, no `..` segment, bounded length. */
function assetPath(raw: unknown, index: number): string {
  const path = str(raw).replace(/^\/+/, '');
  const unsafe = !path
    || path.length > MAX_PATH_LENGTH
    || path.includes('\\')
    || path.split('/').some((segment) => segment === '..');
  if (unsafe) throw new Error(`assets[${index}].path is not a valid dist-relative path`);
  return path;
}

function decodeBase64(raw: unknown, index: number): Uint8Array {
  try {
    return base64ToBytes(str(raw));
  } catch {
    // error-logging: surfaced to the caller as a validation error naming the bad asset.
    throw new Error(`assets[${index}].contentBase64 is not valid base64`);
  }
}

/** Validate `site.publish` assets and shape them as the multipart body the publish route reads. */
export function buildPublishForm(args: Json): FormData {
  const assets = args.assets;
  if (!Array.isArray(assets) || assets.length === 0) throw new Error('assets must be a non-empty array');
  if (assets.length > MAX_PUBLISH_ASSETS) throw new Error(`assets is limited to ${MAX_PUBLISH_ASSETS} files`);
  const form = new FormData();
  const seen = new Set<string>();
  let total = 0;
  assets.forEach((entry, index) => {
    const asset = (entry && typeof entry === 'object' ? entry : {}) as Json;
    const path = assetPath(asset.path, index);
    if (seen.has(path)) throw new Error(`assets[${index}].path is duplicated`);
    seen.add(path);
    const bytes = decodeBase64(asset.contentBase64, index);
    total += bytes.length;
    if (total > MAX_PUBLISH_BYTES) throw new Error(`assets exceed ${MAX_PUBLISH_BYTES / (1024 * 1024)} MiB in total`);
    form.append(path, new Blob([bytes]), path);
  });
  const subdomain = str(args.subdomain).trim();
  if (subdomain) form.append('subdomain', subdomain);
  return form;
}

const projectPath = (a: Json): string => `/api/ide/projects/${idArg(a.projectId, 'projectId')}`;

export const SITE_DEPLOY_TOOLS: BuiltinTool[] = [
  {
    ...definitions['site.deploy_targets'],
    run: (ctx, a) => replayRoute(ctx, 'GET', `${projectPath(a)}/deploy-targets`),
  },
  {
    ...definitions['site.status'],
    run: (ctx, a) => replayRoute(ctx, 'GET', `${projectPath(a)}/site`),
  },
  {
    ...definitions['site.publish'],
    run: async (ctx, a) => {
      refuseAgent(ctx);
      return replayRoute(ctx, 'POST', `${projectPath(a)}/publish`, undefined, { form: buildPublishForm(a) });
    },
  },
  {
    ...definitions['site.releases'],
    run: (ctx, a) => replayRoute(ctx, 'GET', `${projectPath(a)}/site/releases`),
  },
  {
    ...definitions['site.restore_release'],
    run: async (ctx, a) => {
      refuseAgent(ctx);
      const token = versionTokenArg(a.versionToken);
      return replayRoute(ctx, 'POST', `${projectPath(a)}/site/releases/${encodeURIComponent(token)}/restore`);
    },
  },
  {
    ...definitions['site.deploy_runs'],
    run: (ctx, a) => replayRoute(ctx, 'GET', `${projectPath(a)}/deploys`),
  },
  {
    ...definitions['site.redeploy_worker'],
    run: async (ctx, a) => {
      refuseAgent(ctx);
      const sha = shaArg(a.sha);
      return replayRoute(ctx, 'POST', `${projectPath(a)}/deploys/worker/redeploy`, { sha });
    },
  },
];
