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

type Json = Record<string, unknown>;

// --- tiny JSON-schema helpers (same shapes the main catalog uses) ------------
const N = { type: 'number' } as const;
const S = { type: 'string' } as const;
const obj = (properties: Json, required: string[] = []): Json => ({ type: 'object', properties, required });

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
    const bin = atob(str(raw));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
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
    tool: 'site.deploy_targets',
    mutates: false,
    description: 'List where this project can be deployed (static subdomain, Workers, GitHub Actions) and which are available.',
    parameters: obj({ projectId: N }, ['projectId']),
    run: (ctx, a) => replayRoute(ctx, 'GET', `${projectPath(a)}/deploy-targets`),
  },
  {
    tool: 'site.status',
    mutates: false,
    description: 'The published site for this project: its subdomain, live URL and current version.',
    parameters: obj({ projectId: N }, ['projectId']),
    run: (ctx, a) => replayRoute(ctx, 'GET', `${projectPath(a)}/site`),
  },
  {
    tool: 'site.publish',
    mutates: true,
    description:
      'Publish a BUILT app to its xxx.builderforce.ai subdomain. Build locally first (for example npm run build), then send the contents of the dist/ folder as assets '
      + '(path relative to dist, base64 content). Optionally pass a subdomain to claim. Returns the live url and versionToken.',
    parameters: obj({
      projectId: N,
      subdomain: S,
      assets: {
        type: 'array',
        items: obj({ path: S, contentBase64: S }, ['path', 'contentBase64']),
      },
    }, ['projectId', 'assets']),
    run: async (ctx, a) => {
      refuseAgent(ctx);
      return replayRoute(ctx, 'POST', `${projectPath(a)}/publish`, undefined, { form: buildPublishForm(a) });
    },
  },
  {
    tool: 'site.releases',
    mutates: false,
    description: 'List the published versions of this project\'s site. Use a versionToken from here with site.restore_release to roll back.',
    parameters: obj({ projectId: N }, ['projectId']),
    run: (ctx, a) => replayRoute(ctx, 'GET', `${projectPath(a)}/site/releases`),
  },
  {
    tool: 'site.restore_release',
    mutates: true,
    description: 'Roll the live site back to an earlier release. Get the versionToken from site.releases.',
    parameters: obj({ projectId: N, versionToken: S }, ['projectId', 'versionToken']),
    run: async (ctx, a) => {
      refuseAgent(ctx);
      const token = versionTokenArg(a.versionToken);
      return replayRoute(ctx, 'POST', `${projectPath(a)}/site/releases/${encodeURIComponent(token)}/restore`);
    },
  },
  {
    tool: 'site.deploy_runs',
    mutates: false,
    description: 'Recent deploy runs for this project (CI publishes and Worker deploys), with their steps and outcome.',
    parameters: obj({ projectId: N }, ['projectId']),
    run: (ctx, a) => replayRoute(ctx, 'GET', `${projectPath(a)}/deploys`),
  },
  {
    tool: 'site.redeploy_worker',
    mutates: true,
    description: 'Redeploy a previously recorded Worker commit (rollback for the Workers target). Take the sha from site.deploy_runs.',
    parameters: obj({ projectId: N, sha: S }, ['projectId', 'sha']),
    run: async (ctx, a) => {
      refuseAgent(ctx);
      const sha = shaArg(a.sha);
      return replayRoute(ctx, 'POST', `${projectPath(a)}/deploys/worker/redeploy`, { sha });
    },
  },
];
