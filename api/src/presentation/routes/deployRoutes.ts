/**
 * GitHub Actions deploy ingress — POST /api/deploy/github
 *
 * The public half of the "pipeline uses GitHub" path. A workflow in the user's
 * own repo (see `deployWorkflow.ts`) builds the project on a GitHub runner and
 * posts `dist/` here.
 *
 * Deliberately NOT behind `authMiddleware`: there is no tenant JWT on a CI
 * runner. Authentication is the GitHub Actions OIDC token in the Authorization
 * header, which proves WHICH REPOSITORY is calling. Authorization is then the
 * existing repo↔project binding: a repo may only deploy to the project it is
 * linked to, and the tenant is read from that row rather than from the request.
 * So a valid token for repo A can never publish to a project linked to repo B.
 */

import { Hono } from 'hono';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import { projectRepositories, projects } from '../../infrastructure/database/schema';
import { verifyGitHubOidcToken } from '../../application/ide/githubOidc';
import { publishStaticSite, assetsFromFormData } from '../../application/ide/publishStaticSite';
import { recordWorkerDeployment } from '../../application/backend';
import { parseOptionalBody, z } from './requestBody';

/** The deploy workflow reports the URL it published (the handler answers "url is
 *  required") and the commit it deployed — the Worker's release history. */
const WorkerDeploymentBody = z.object({
  url: z.string().nullish(),
  sha: z.string().regex(/^[0-9a-f]{40}$/).nullish(),
});

export function createDeployRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.post('/github', async (c) => {
    const bucket = c.env.UPLOADS;
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);

    const auth = c.req.header('Authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      return c.json({ error: 'Missing GitHub OIDC token. The workflow needs `id-token: write`.' }, 401);
    }

    const verified = await verifyGitHubOidcToken(c.env, token);
    if (!verified.ok) return c.json({ error: verified.error }, 401);

    const [owner, repo] = verified.claims.repository.split('/');
    const db = requestDb(c);

    // The repo↔project binding IS the authorization. Prefer the default binding
    // when a repo somehow backs more than one project.
    const [binding] = await db
      .select({
        projectId: projectRepositories.projectId,
        tenantId: projectRepositories.tenantId,
        name: projects.name,
      })
      .from(projectRepositories)
      .innerJoin(projects, eq(projects.id, projectRepositories.projectId))
      .where(and(
        eq(projectRepositories.provider, 'github'),
        sql`lower(${projectRepositories.owner}) = lower(${owner})`,
        sql`lower(${projectRepositories.repo}) = lower(${repo})`,
      ))
      .orderBy(desc(projectRepositories.isDefault), asc(projectRepositories.createdAt))
      .limit(1);

    if (!binding) {
      return c.json({
        error: `Repository "${verified.claims.repository}" is not linked to a Builderforce project. `
          + 'Connect it from the IDE (Settings → Repository) first.',
      }, 404);
    }

    const form = await c.req.formData();
    const result = await publishStaticSite({
      env: c.env,
      db,
      bucket,
      projectId: Number(binding.projectId),
      tenantId: Number(binding.tenantId),
      projectName: String(binding.name ?? ''),
      requestedSubdomain: form.get('subdomain') as string | null,
      // This route IS the CI producer (OIDC-authenticated, built on a runner), so
      // its releases are labelled as such in the rollback list.
      source: 'github',
      assets: assetsFromFormData(form, ['subdomain']),
    });
    if (!result.ok) return c.json({ error: result.error }, result.status);

    const { ok: _ok, ...body } = result;
    return c.json({ ...body, repository: verified.claims.repository, sha: verified.claims.sha }, 201);
  });

  /**
   * The `github-worker` backend reporting where it landed.
   *
   * Same trust model as `/github` above — the OIDC token proves the repository,
   * the repo↔project binding is the authorization — but a different payload: this
   * one carries no assets, only the deployed origin. Without it the strategy is
   * generate-only and the UI keeps offering the Builderforce ingress as the place
   * to point webhooks, which for a customer-hosted Worker is the wrong address.
   */
  router.post('/worker', async (c) => {
    const auth = c.req.header('Authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      return c.json({ error: 'Missing GitHub OIDC token. The workflow needs `id-token: write`.' }, 401);
    }

    const verified = await verifyGitHubOidcToken(c.env, token);
    if (!verified.ok) return c.json({ error: verified.error }, 401);

    const body = await parseOptionalBody(c, WorkerDeploymentBody);
    if (typeof body.url !== 'string' || !body.url.trim()) {
      return c.json({ error: 'url is required' }, 400);
    }

    const [owner, repo] = verified.claims.repository.split('/');
    const db = requestDb(c);
    const [binding] = await db
      .select({ projectId: projectRepositories.projectId, tenantId: projectRepositories.tenantId })
      .from(projectRepositories)
      .where(and(
        eq(projectRepositories.provider, 'github'),
        sql`lower(${projectRepositories.owner}) = lower(${owner})`,
        sql`lower(${projectRepositories.repo}) = lower(${repo})`,
      ))
      .orderBy(desc(projectRepositories.isDefault), asc(projectRepositories.createdAt))
      .limit(1);

    if (!binding) {
      return c.json({
        error: `Repository "${verified.claims.repository}" is not linked to a Builderforce project.`,
      }, 404);
    }

    const recorded = await recordWorkerDeployment(c.env, db, {
      tenantId: Number(binding.tenantId),
      projectId: Number(binding.projectId),
      url: body.url.trim(),
      // Only a workflow that can redeploy a commit (the current Worker one) reports `sha`.
      // The AWS/GCP/Azure workflows and a pre-rollback Worker workflow do not, and their
      // deploys must not enter the rollback allow-list, so there is no OIDC-commit fallback.
      sha: body.sha ?? null,
    });
    if (!recorded.ok) return c.json({ error: recorded.reason }, 400);

    return c.json({ url: recorded.url, repository: verified.claims.repository, sha: verified.claims.sha }, 201);
  });

  return router;
}
