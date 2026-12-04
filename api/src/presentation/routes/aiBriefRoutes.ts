/**
 * Daily AI Brief - /api/ai-brief/* (docs/specs/daily-ai-brief.md). PUBLIC, no auth: the brief is blog
 * content, so these are the same public reads as `GET /api/release-notes` (global CORS, no session).
 *
 *   GET /latest        200 BriefIssueDto | 404 { error: 'no_issue' }
 *   GET /issues        ?cursor=&limit= (<= 30)                 -> BriefIssueListDto
 *   GET /issues/:date  YYYY-MM-DD                              200 BriefIssueDto | 404 { error: 'not_found' }
 *   GET /library       ?q=&category=&cursor=&limit= (<= 50)    -> BriefLibraryDto
 *
 * The routes take the application read use cases (`aiBriefReadsFor`) and never touch a table; every read is
 * cached under the `ai-brief` version token there. The wire shapes are `@builderforce/ai-brief-contract`.
 */
import { Hono } from 'hono';
import { isBriefDate, isRadarCategory } from '@builderforce/ai-brief-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import {
  ISSUES_DEFAULT_LIMIT,
  ISSUES_MAX_LIMIT,
  InvalidCursorError,
  LIBRARY_DEFAULT_LIMIT,
  LIBRARY_MAX_LIMIT,
  aiBriefReadsFor,
} from '../../application/aiBrief/aiBriefReads';
import { limitParam } from './queryParams';

export function createAiBriefRoutes(db: Db) {
  const router = new Hono<HonoEnv>();
  const reads = (env: unknown) => aiBriefReadsFor(env as Env, db);

  router.get('/latest', async (c) => {
    const issue = await reads(c.env).latest();
    return issue ? c.json(issue) : c.json({ error: 'no_issue' }, 404);
  });

  router.get('/issues', async (c) => {
    try {
      return c.json(await reads(c.env).issues({
        cursor: c.req.query('cursor') || undefined,
        limit: limitParam(c.req.query('limit'), ISSUES_DEFAULT_LIMIT, ISSUES_MAX_LIMIT),
      }));
    } catch (error) {
      if (error instanceof InvalidCursorError) return c.json({ error: 'invalid_cursor' }, 400);
      throw error;
    }
  });

  router.get('/issues/:date', async (c) => {
    const date = c.req.param('date');
    if (!isBriefDate(date)) return c.json({ error: 'invalid_date' }, 400);
    const issue = await reads(c.env).issueByDate(date);
    return issue ? c.json(issue) : c.json({ error: 'not_found' }, 404);
  });

  router.get('/library', async (c) => {
    const category = c.req.query('category') || undefined;
    if (category !== undefined && !isRadarCategory(category)) return c.json({ error: 'invalid_category' }, 400);
    try {
      return c.json(await reads(c.env).library({
        q: c.req.query('q') || undefined,
        category,
        cursor: c.req.query('cursor') || undefined,
        limit: limitParam(c.req.query('limit'), LIBRARY_DEFAULT_LIMIT, LIBRARY_MAX_LIMIT),
      }));
    } catch (error) {
      if (error instanceof InvalidCursorError) return c.json({ error: 'invalid_cursor' }, 400);
      throw error;
    }
  });

  return router;
}
