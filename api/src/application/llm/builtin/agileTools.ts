/**
 * agile built-in tools — the `agile` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq, desc, type SQL } from 'drizzle-orm';
import {
  socControls,
  socEvidence,
  pokerSessions,
  pokerStories,
  pokerVotes,
  retrospectives,
  retroItems,
  boardConnections,
} from '../../../infrastructure/database/schema';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import { N, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { patchStr, touchedPatch } from '../builtinToolPatch';
import { requireSegmentRow, updateSegmentRow } from '../builtinSegmentScope';
import { segmentTool, deleteTool } from './toolFactories';

export const AGILE_TOOLS: BuiltinTool[] = [
  // ---- Governance (SOC 2) — soc_controls + soc_evidence. Both segment-scoped. The
  //       finops collision table was renamed to finops_soc_controls (mig 0254); these
  //       are the GOVERNANCE tables. seed SKIPPED (bulk control-set generation). ----
  segmentTool({ tool: 'governance_soc2.list_controls', mutates: false, description: 'List SOC 2 controls and their status.', parameters: obj({}), run: async (ctx, _a, seg) => { return ctx.db.select().from(socControls).where(and(eq(socControls.tenantId, ctx.tenantId), eq(socControls.segmentId, seg))).orderBy(socControls.controlRef).limit(500); } }),
  segmentTool({
    tool: 'governance_soc2.patch_control', mutates: true,
    description: 'Update a SOC 2 control (status/owner/notes). status: not_started|in_progress|ready|out_of_scope.',
    parameters: obj({ id: S, status: { type: 'string', enum: ['not_started', 'in_progress', 'ready', 'out_of_scope'] }, ownerId: S, notes: S }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { status: patchStr, ownerId: patchStr, notes: patchStr });
      return updateSegmentRow(ctx, socControls, seg, str(a.id), patch, 'control');
    },
  }),
  {
    tool: 'governance_soc2.add_evidence', mutates: true,
    description: 'Attach evidence to a SOC 2 control (verified via the parent control, tenant+segment-scoped).',
    parameters: obj({ id: S, title: S, evidenceType: S, url: S, note: S }, ['id', 'title', 'evidenceType']),
    run: async (ctx, a) => {
      const { row: control, seg } = await requireSegmentRow(ctx, socControls, str(a.id), 'control');
      const [row] = await ctx.db.insert(socEvidence).values({ tenantId: ctx.tenantId, segmentId: seg, controlId: control.id, title: str(a.title), evidenceType: str(a.evidenceType), url: a.url != null ? str(a.url) : null, note: a.note != null ? str(a.note) : null }).returning();
      return row;
    },
  },

  // ---- Agile: planning poker — sessions + stories + votes. All segment-scoped; stories/votes
  //       are verified via their tenant+segment-scoped parent before any child write. ----
  segmentTool({ tool: 'poker.list_sessions', mutates: false, description: 'List planning-poker sessions.', parameters: obj({}), run: async (ctx, _a, seg) => { return ctx.db.select().from(pokerSessions).where(and(eq(pokerSessions.tenantId, ctx.tenantId), eq(pokerSessions.segmentId, seg))).orderBy(desc(pokerSessions.updatedAt)).limit(200); } }),
  {
    tool: 'poker.create_session', mutates: true,
    description: 'Create a planning-poker session. votingSystem: fibonacci|t_shirt|powers_of_2 (default fibonacci).',
    parameters: obj({ name: S, votingSystem: S }, ['name']),
    run: async (ctx, a) => {
      const name = str(a.name).trim(); if (!name) throw new Error('name is required');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const [row] = await ctx.db.insert(pokerSessions).values({ tenantId: ctx.tenantId, segmentId: seg, name, ...(a.votingSystem != null ? { votingSystem: str(a.votingSystem) } : {}) }).returning();
      return row;
    },
  },
  segmentTool({ tool: 'poker.get_session', mutates: false, description: 'Get a poker session (with its stories).', parameters: obj({ id: S }, ['id']), run: async (ctx, a, seg) => { const [session] = await ctx.db.select().from(pokerSessions).where(and(eq(pokerSessions.id, str(a.id)), eq(pokerSessions.tenantId, ctx.tenantId), eq(pokerSessions.segmentId, seg))).limit(1); if (!session) return null; const stories = await ctx.db.select().from(pokerStories).where(and(eq(pokerStories.sessionId, session.id), eq(pokerStories.tenantId, ctx.tenantId), eq(pokerStories.segmentId, seg))).orderBy(pokerStories.position); return { ...session, stories }; } }),
  {
    tool: 'poker.add_story', mutates: true,
    description: 'Add a story to a poker session.',
    parameters: obj({ sessionId: S, title: S, description: S }, ['sessionId', 'title']),
    run: async (ctx, a) => {
      const title = str(a.title).trim(); if (!title) throw new Error('title is required');
      const { row: session, seg } = await requireSegmentRow(ctx, pokerSessions, str(a.sessionId), 'session');
      const [row] = await ctx.db.insert(pokerStories).values({ tenantId: ctx.tenantId, segmentId: seg, sessionId: session.id, title, description: a.description != null ? str(a.description) : null }).returning();
      return row;
    },
  },
  {
    tool: 'poker.vote', mutates: true,
    description: 'Cast a vote on a story (system user). One vote per story is kept (upsert by story).',
    parameters: obj({ storyId: S, value: S }, ['storyId', 'value']),
    run: async (ctx, a) => {
      const { row: story, seg } = await requireSegmentRow(ctx, pokerStories, str(a.storyId), 'story');
      const [row] = await ctx.db.insert(pokerVotes).values({ tenantId: ctx.tenantId, segmentId: seg, storyId: story.id, userId: 'system', value: str(a.value) }).returning();
      return row;
    },
  },
  {
    tool: 'poker.reveal', mutates: true,
    description: 'Reveal all votes on a story.',
    parameters: obj({ storyId: S }, ['storyId']),
    run: async (ctx, a) => {
      const { row: story, seg } = await requireSegmentRow(ctx, pokerStories, str(a.storyId), 'story');
      await ctx.db.update(pokerVotes).set({ isRevealed: true, updatedAt: new Date() }).where(and(eq(pokerVotes.storyId, story.id), eq(pokerVotes.tenantId, ctx.tenantId), eq(pokerVotes.segmentId, seg)));
      return { revealed: str(a.storyId) };
    },
  },

  // ---- Agile: retrospectives — retros + items. Both segment-scoped; items verified via parent. ----
  segmentTool({ tool: 'retro.list', mutates: false, description: 'List retrospectives.', parameters: obj({}), run: async (ctx, _a, seg) => { return ctx.db.select().from(retrospectives).where(and(eq(retrospectives.tenantId, ctx.tenantId), eq(retrospectives.segmentId, seg))).orderBy(desc(retrospectives.updatedAt)).limit(200); } }),
  {
    tool: 'retro.create', mutates: true,
    description: 'Create a retrospective. template: start_stop_continue|mad_sad_glad|4ls (default start_stop_continue).',
    parameters: obj({ name: S, template: S }, ['name']),
    run: async (ctx, a) => {
      const name = str(a.name).trim(); if (!name) throw new Error('name is required');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const [row] = await ctx.db.insert(retrospectives).values({ tenantId: ctx.tenantId, segmentId: seg, name, ...(a.template != null ? { template: str(a.template) } : {}) }).returning();
      return row;
    },
  },
  segmentTool({ tool: 'retro.get', mutates: false, description: 'Get a retrospective (with its items).', parameters: obj({ id: S }, ['id']), run: async (ctx, a, seg) => { const [retro] = await ctx.db.select().from(retrospectives).where(and(eq(retrospectives.id, str(a.id)), eq(retrospectives.tenantId, ctx.tenantId), eq(retrospectives.segmentId, seg))).limit(1); if (!retro) return null; const items = await ctx.db.select().from(retroItems).where(and(eq(retroItems.retroId, retro.id), eq(retroItems.tenantId, ctx.tenantId), eq(retroItems.segmentId, seg))).orderBy(desc(retroItems.createdAt)); return { ...retro, items }; } }),
  {
    tool: 'retro.add_item', mutates: true,
    description: 'Add an item to a retrospective (category matches the template column, e.g. start/stop/continue).',
    parameters: obj({ retroId: S, category: S, content: S }, ['retroId', 'category', 'content']),
    run: async (ctx, a) => {
      const content = str(a.content).trim(); if (!content) throw new Error('content is required');
      const { row: retro, seg } = await requireSegmentRow(ctx, retrospectives, str(a.retroId), 'retro');
      const [row] = await ctx.db.insert(retroItems).values({ tenantId: ctx.tenantId, segmentId: seg, retroId: retro.id, category: str(a.category), content }).returning();
      return row;
    },
  },

  // ---- External board connections (Jira/GitHub PM sync). Segment-scoped. sync SKIPPED
  //       (triggers an external provider sync, a side-effect; not a table op). ----
  segmentTool({ tool: 'board_connections.list', mutates: false, description: 'List external board connections (Jira/GitHub PM sync), optionally by project.', parameters: obj({ projectId: N }), run: async (ctx, a, seg) => { const conds: SQL[] = [eq(boardConnections.tenantId, ctx.tenantId), eq(boardConnections.segmentId, seg)]; if (a.projectId != null) conds.push(eq(boardConnections.projectId, idArg(a.projectId, 'projectId'))); return ctx.db.select().from(boardConnections).where(and(...conds)).orderBy(desc(boardConnections.createdAt)).limit(200); } }),
  segmentTool({
    tool: 'board_connections.create', mutates: true,
    description: 'Create an external board connection on a project.',
    parameters: obj({ projectId: N, provider: S, credentialId: S, externalBoardId: S }, ['projectId', 'provider']),
    run: async (ctx, a, seg) => {
      await ctx.projects.getProject(idArg(a.projectId, 'projectId'), ctx.tenantId); // tenant-ownership guard
      const [row] = await ctx.db.insert(boardConnections).values({ tenantId: ctx.tenantId, segmentId: seg, projectId: idArg(a.projectId, 'projectId'), provider: str(a.provider), credentialId: a.credentialId != null ? str(a.credentialId) : null, externalBoardId: a.externalBoardId != null ? str(a.externalBoardId) : null }).returning();
      return row;
    },
  }),
  segmentTool({
    tool: 'board_connections.update', mutates: true,
    description: 'Update an external board connection (status/externalBoardId).',
    parameters: obj({ id: S, status: S, externalBoardId: S }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { status: patchStr, externalBoardId: patchStr });
      return updateSegmentRow(ctx, boardConnections, seg, str(a.id), patch, 'board connection');
    },
  }),
  deleteTool({ tool: 'board_connections.remove', description: 'Delete an external board connection.', table: boardConnections }),
];
