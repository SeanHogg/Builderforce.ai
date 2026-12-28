import { chatsTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * chats built-in tools — the `chats` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { reportedFallback } from '../../observability/caughtErrorReporter';
import { and, eq, desc } from 'drizzle-orm';
import { addManagerDirective } from '../../manager/managerDirectives';
import { createManagerCoachingTask } from '../../manager/ManagerService';
import { isLifecycleManagedTask } from '../../kanban/managedExecutionGuard';
import { executeAsAddressedAgent } from '../../brain/addressedAgentRun';
import { bumpChatStructure } from '../../brain/chatCacheVersions';
import { brainChats } from '../../../infrastructure/database/schema';
import { type Env } from '../../../env';
import { buildRuntimeService } from '../../../buildRuntimeService';
import { ChatTicketService, ticketKindForTaskType } from '../../brain/ChatTicketService';
import { chatAccessUserFor } from '../../brain/chatTicketAccess';
import { TICKET_KINDS } from '../../brain/chatTicketTypes';
import { readChatRunHistoryForCaller } from '../../brain/chatRunHistory';
import { BrainService } from '../../brain/BrainService';
import { normalizeChatTitle } from '../../brain/chatTitle';
import { N, num, obj, S, str, type Json } from '../builtinToolSchema';
import { getTenantTask, replayRoute, type BuiltinTool } from '../builtinToolContext';
import { maskSecurityTasks } from '../builtinTaskVisibility';
import { idArg, withTicketSyncIds } from '../builtinToolIds';
import { segmentTool } from './toolFactories';
import { MERGE_GRANT_NOT_HERE } from './shared';

export const CHATS_TOOLS: BuiltinTool[] = [
  // ---- Brain chats (CRUD) — the LIVE unified `brain_chats` table
  // (origin='brainstorm'), the SAME rows the web + VS Code Brain read/write, so a
  // chat created via MCP shows up in the actual Brain (these tools used to target
  // the old orphaned Brain-only table, dropped in 0272). Scoped by tenant +
  // origin, and by user when the caller is a real user (gateway keys are
  // tenant-wide). summarize SKIPPED (needs an LLM call, not a table op). ----
  { ...definitions['brain.list'], run: async (ctx, a) => { const conds = [eq(brainChats.tenantId, ctx.tenantId), eq(brainChats.origin, 'brainstorm'), eq(brainChats.isArchived, false)]; if (ctx.userId) conds.push(eq(brainChats.userId, ctx.userId)); if (a.projectId != null) conds.push(eq(brainChats.projectId, idArg(a.projectId, 'projectId'))); return ctx.db.select().from(brainChats).where(and(...conds)).orderBy(desc(brainChats.updatedAt)).limit(a.limit != null ? num(a.limit) : 100); } },
  { ...definitions['brain.get'], run: async (ctx, a) => { const conds = [eq(brainChats.id, idArg(a.id, 'id')), eq(brainChats.tenantId, ctx.tenantId), eq(brainChats.origin, 'brainstorm')]; if (ctx.userId) conds.push(eq(brainChats.userId, ctx.userId)); return (await ctx.db.select().from(brainChats).where(and(...conds)).limit(1))[0] ?? null; } },
  segmentTool({
    ...definitions['brain.create'],
    run: async (ctx, a, seg) => {
      const [row] = await ctx.db.insert(brainChats).values({ tenantId: ctx.tenantId, segmentId: seg, userId: ctx.userId ?? 'system', origin: 'brainstorm', ...(a.title != null ? { title: normalizeChatTitle(str(a.title)) } : {}), projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null }).returning();
      return row;
    },
  }),
  {
    ...definitions['brain.update'],
    run: async (ctx, a) => {
      const patch: Json = { updatedAt: new Date() };
      if (a.title != null) patch.title = normalizeChatTitle(str(a.title));
      if (a.projectId !== undefined) patch.projectId = a.projectId === null ? null : idArg(a.projectId, 'projectId');
      const conds = [eq(brainChats.id, idArg(a.id, 'id')), eq(brainChats.tenantId, ctx.tenantId), eq(brainChats.origin, 'brainstorm')];
      if (ctx.userId) conds.push(eq(brainChats.userId, ctx.userId));
      const [row] = await ctx.db.update(brainChats).set(patch).where(and(...conds)).returning();
      if (!row) throw new Error('chat not found');
      await bumpChatStructure(row.id, ctx.env);
      return row;
    },
  },
  { ...definitions['brain.delete'], run: async (ctx, a) => { const conds = [eq(brainChats.id, idArg(a.id, 'id')), eq(brainChats.tenantId, ctx.tenantId), eq(brainChats.origin, 'brainstorm')]; if (ctx.userId) conds.push(eq(brainChats.userId, ctx.userId)); const [row] = await ctx.db.update(brainChats).set({ isArchived: true, updatedAt: new Date() }).where(and(...conds)).returning({ id: brainChats.id }); if (row) await bumpChatStructure(row.id, ctx.env); return { archived: row != null }; } },

  // ---- Chat ↔ ticket links, lineage, consolidation, agent invites ----
  // Tie a Brain chat to work items of ANY tier (portfolio | objective/OKR |
  // initiative | epic | task), MANY-to-MANY, with a health (% done) summary and
  // chat↔ticket lineage; merge chats into one; invite/tag agents to execute.
  // All logic lives in ChatTicketService (shared with the HTTP routes).
  { ...definitions['chats.get_messages'], run: async (ctx, a) => { const svc = new ChatTicketService(ctx.db, ctx.env as Env); const r = await svc.listMessages(ctx.tenantId, idArg(a.chatId, 'chatId'), ctx.userId ?? null, a.limit != null ? num(a.limit) : 200); if (!Array.isArray(r)) throw new Error(r.error); return r; } },
  { ...definitions['chats.list_tickets'], run: async (ctx, a) => { const svc = new ChatTicketService(ctx.db, ctx.env as Env); const r = await svc.listTicketPageForChat(ctx.tenantId, idArg(a.chatId, 'chatId'), ctx.userId ?? null, { status: a.status != null ? str(a.status) : undefined, kind: a.kind != null ? str(a.kind) : undefined, openOnly: a.openOnly === true, limit: a.limit != null ? num(a.limit) : undefined, offset: a.offset != null ? num(a.offset) : undefined }); if ('error' in r) throw new Error(r.error); return { ...r, tickets: withTicketSyncIds(r.tickets) }; } },
  // The kind list is TICKET_KINDS itself, so a kind the link use case accepts (retro, poker) is never refused by the schema.
  { ...definitions['chats.link_ticket'], description: `Tie a Brain chat to an EXISTING work item (an item you create is linked to your chat automatically). kind = ${TICKET_KINDS.join('|')}; ref = the task/epic/gap id (number) or the other tiers' UUID. linkType='created' records that this chat SPAWNED the ticket (lineage); 'linked' (default) attaches an existing one.`, parameters: obj({ chatId: N, kind: { type: 'string', enum: [...TICKET_KINDS] }, ref: S, linkType: { type: 'string', enum: ['linked', 'created'] } }, ['chatId', 'kind', 'ref']), run: async (ctx, a) => { const svc = new ChatTicketService(ctx.db, ctx.env as Env); const chatId = idArg(a.chatId, 'chatId'); const r = await svc.linkTicket(ctx.tenantId, chatId, chatAccessUserFor(ctx, chatId), { kind: str(a.kind), ref: str(a.ref), linkType: a.linkType === 'created' ? 'created' : 'linked', createdBy: ctx.agentRef ?? ctx.userId ?? null }); if ('error' in r) throw new Error(r.error); return r; } },
  { ...definitions['chats.unlink_ticket'], run: async (ctx, a) => { const svc = new ChatTicketService(ctx.db, ctx.env as Env); const chatId = idArg(a.chatId, 'chatId'); const r = await svc.unlinkTicket(ctx.tenantId, chatId, chatAccessUserFor(ctx, chatId), str(a.kind), str(a.ref)); if ('error' in r) throw new Error(r.error); return r; } },
  { ...definitions['chats.ticket_lineage'], run: async (ctx, a) => { const svc = new ChatTicketService(ctx.db, ctx.env as Env); return svc.listChatsForTicket(ctx.tenantId, str(a.kind), str(a.ref)); } },
  { ...definitions['chats.consolidate'], run: async (ctx, a) => { const svc = new ChatTicketService(ctx.db, ctx.env as Env); const ids = Array.isArray(a.sourceChatIds) ? (a.sourceChatIds as unknown[]).map((x) => idArg(x, 'sourceChatIds')) : []; const r = await svc.consolidate(ctx.tenantId, ctx.userId ?? null, { targetChatId: idArg(a.targetChatId, 'targetChatId'), sourceChatIds: ids }); if ('error' in r) throw new Error(r.error); return r; } },
  { ...definitions['chats.list_agents'], run: async (ctx, a) => { const svc = new ChatTicketService(ctx.db, ctx.env as Env); const r = await svc.listAgents(ctx.tenantId, idArg(a.chatId, 'chatId'), ctx.userId ?? null); if ('error' in r) throw new Error(r.error); return r; } },
  { ...definitions['chats.runs'], run: async (ctx, a) => { const r = await readChatRunHistoryForCaller(ctx.db, ctx.tenantId, idArg(a.chatId, 'chatId'), ctx.userId ?? null, a.limit != null ? num(a.limit) : undefined); if (!r) throw new Error('Chat not found'); return r; } },
  {
    ...definitions['chats.post_to_brain'],
    // chatId is deliberately absent from the advertised schema: the runtime injects
    // the verified origin after the model call, so the agent cannot redirect a post.
    run: async (ctx, a) => {
      if (!ctx.agentRef) throw new Error('Only an attributed cloud agent may post an execution update.');
      const svc = new BrainService(ctx.db);
      const result = await svc.postExecutionUpdate(idArg(a.chatId, 'chatId'), ctx.tenantId, {
        agentRef: ctx.agentRef,
        content: str(a.content),
      });
      if ('error' in result) throw new Error(result.error);
      return result;
    },
  },
  { ...definitions['chats.invite_agent'], run: async (ctx, a) => { const svc = new ChatTicketService(ctx.db, ctx.env as Env); const r = await svc.inviteAgent(ctx.tenantId, idArg(a.chatId, 'chatId'), ctx.userId ?? null, { agentRef: str(a.agentRef), agentKind: a.agentKind != null ? str(a.agentKind) : undefined, role: a.role != null ? str(a.role) : undefined }); if ('error' in r) throw new Error(r.error); return r; } },
  {
    ...definitions['chats.dispatch_agent'],
    description: "Tag an invited agent to EXECUTE: assign it to a task/epic (typically one linked to the chat — see chats.list_tickets) and start a run immediately, joining it to this chat so it narrates here and can be steered mid-run with executions.post_message. Returns the started execution. Only task/epic tickets are runnable. Use this for work the CURRENT session cannot do itself — a long or repetitive job, or work that must run elsewhere; if you have the workspace file tools and could make the change in a few calls, make it instead of hiring an agent to make it. On a lifecycle-managed board the stage's authorized role decides who executes, so the agent that actually runs may differ from `agentRef` — the response says which one it is. The PERSON in this chat directing the dispatch is the authority: their dispatch overrides every governance gate (an unstaffed lane, a managed stage with no bound role, a human gate, a tripped failure breaker) — the run is recorded under their name (`overrode` names the gate) and cannot advance the lane on its own. Only a billing entitlement refusal (cloud-run or token allowance) stands: read it and report it, do not retry the identical dispatch. " + MERGE_GRANT_NOT_HERE,
    parameters: obj({ chatId: N, agentRef: S, taskId: N }, ['chatId', 'agentRef', 'taskId']),
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('dispatch unavailable in this context');
      const svc = new ChatTicketService(ctx.db, ctx.env);
      const taskId = idArg(a.taskId, 'taskId');
      // Record the agent as a chat participant (idempotent) — this is what lets the run
      // narrate here and be steered with `executions.post_message`.
      const invited = await svc.inviteAgent(ctx.tenantId, idArg(a.chatId, 'chatId'), ctx.userId ?? null, { agentRef: str(a.agentRef) });
      if ('error' in invited) throw new Error(invited.error);
      // Assign the agent to the ticket, then start a run — reuses the real routes'
      // authz + the single cloud-run dispatcher (no duplicated dispatch logic).
      //
      // EXCEPT on a lifecycle-managed board, where the Assignee is the COORDINATOR and
      // never the executor. There the assignment does not change who runs (the stage's
      // authorized role decides that) and it is not harmless: the task assignment is
      // authoritative for the manifest's `owner` slot, so overwriting it discards the
      // evidence recorded against the previous owner. Dispatch, do not reassign.
      const managed = await isLifecycleManagedTask(ctx.db, ctx.tenantId, taskId).catch(reportedFallback(false, { source: 'application/llm/builtin/chatsTools.ts', operation: 'isLifecycleManagedTask' }));
      if (!managed) await replayRoute(ctx, 'PATCH', `/api/tasks/${taskId}`, { assignedAgentRef: str(a.agentRef) });
      const started = await replayRoute(ctx, 'POST', `/api/tasks/${taskId}/run-now`, { chatId: idArg(a.chatId, 'chatId') });
      // `agentRef` in the result is whoever ACTUALLY runs, which on a managed board is the
      // stage's authorized role holder rather than the agent named in the call. Say so,
      // so a caller never reports the wrong agent as having picked the work up.
      return managed ? { ...(started as object), lifecycleManaged: true, requestedAgentRef: str(a.agentRef) } : started;
    },
  },

  {
    ...definitions['chats.execute_as_agent'],
    run: (ctx, a) => executeAsAddressedAgent(ctx, { chatId: idArg(a.chatId, 'chatId'), directive: str(a.directive), ...(a.taskId != null ? { taskId: idArg(a.taskId, 'taskId') } : {}) }),
  },

  // ---- #hashtag resolution: tag chat-linked tickets so participants can be directed ----
  // Typing #2395 in a chat message references ticket 2395. This tool resolves those
  // tags against the chat's linked tickets (and the broader project when needed) so
  // an agent can show the item, direct a participant to it, or dispatch work on it.
  {
    ...definitions['chats.resolve_hashtag'],
    run: async (ctx, a) => {
      const chatId = idArg(a.chatId, 'chatId');
      const svc = new ChatTicketService(ctx.db, ctx.env as Env);
      const linked = await svc.listTicketsForChat(ctx.tenantId, chatId, ctx.userId ?? null);
      if (!Array.isArray(linked)) throw new Error(linked.error);

      // Extract #N / bare ticket ids from free text. Accepts "#2395", "# 2395", or bare "2395"
      // when the whole string is numeric. Dedupes while preserving first-seen order.
      const text = a.text != null ? str(a.text) : '';
      const seen = new Set<number>();
      const ids: number[] = [];
      // One message's worth of tags — bounds the in-tenant lookups below.
      const MAX_HASHTAGS = 25;
      const push = (n: number) => {
        if (Number.isFinite(n) && n > 0 && !seen.has(n) && ids.length < MAX_HASHTAGS) { seen.add(n); ids.push(n); }
      };
      for (const m of text.matchAll(/#\s*(\d{1,10})\b/g)) push(Number(m[1]));
      if (ids.length === 0 && /^\s*\d{1,10}\s*$/.test(text)) push(Number(text.trim()));

      // No hashtag → return the full linked set (the "what can I tag?" picker).
      if (ids.length === 0) {
        return {
          chatId,
          mode: 'list',
          tickets: linked,
          instruction: 'These are the work items linked to this chat. Reference any of them as #ID in a message to tag it, then use chats.dispatch_agent or chats.link_ticket to act on it.',
        };
      }

      // Resolve each id: prefer a chat-linked match, else look up the ticket by id in-tenant.
      // Only task-like links answer to a numeric #id — a roadmap item or objective whose
      // ref happens to be "12" is not ticket #12.
      const byRef = new Map<string, (typeof linked)[number]>();
      for (const t of linked) {
        if (t.kind === 'task' || t.kind === 'epic' || t.kind === 'gap') byRef.set(t.ref, t);
      }

      // Unlinked ids: tenant-scoped lookup (optionally narrowed to projectId), the shared
      // security mask (a restricted ticket is surfaced, never leaked), then ONE batched
      // health read so progress is derived exactly as it is for the linked chips.
      const scopeProjectId = a.projectId != null ? idArg(a.projectId, 'projectId') : null;
      const lookups = await Promise.all(
        // expected: an id outside this tenant throws NotFound/Forbidden, which means "no such ticket here"
        ids.filter((id) => !byRef.has(String(id))).map((id) => getTenantTask(ctx, id).catch(reportedFallback(null, { source: 'application/llm/builtin/chatsTools.ts', operation: 'getTenantTask' }))),
      );
      const found = await maskSecurityTasks(ctx, lookups
        .filter((t): t is NonNullable<typeof t> => t != null && (scopeProjectId == null || t.projectId === scopeProjectId))
        .map((t) => t.toPlain() as unknown as Record<string, unknown>));
      const kindOf = (row: Record<string, unknown>) => ticketKindForTaskType(typeof row.taskType === 'string' ? row.taskType : null);
      const health = await svc.ticketHealthBatch(ctx.tenantId, found
        .filter((row) => row.restricted !== true)
        .map((row) => ({ kind: kindOf(row), ref: String(row.id) })));
      const healthByRef = new Map([...health.values()].map((h) => [h.ref, h]));
      const foundById = new Map(found.map((row) => [Number(row.id), row]));

      // `?task=<id>` opens the ticket drawer on its own — the board fetches it by id.
      const deepLink = (id: number) => `/projects?tab=tasks&task=${id}`;
      const resolved: Array<{
        hashtag: string;
        id: number;
        title: string;
        status: string | null;
        progressPct: number | null;
        kind: string;
        linked: boolean;
        restricted?: true;
        deepLink: string;
      }> = [];
      const missing: string[] = [];

      for (const id of ids) {
        const tag = `#${id}`;
        const hit = byRef.get(String(id));
        if (hit) {
          if (!hit.exists) { missing.push(tag); continue; }
          resolved.push({
            hashtag: tag, id, title: hit.label, status: hit.status, progressPct: hit.progressPct,
            kind: hit.kind, linked: true, deepLink: deepLink(id),
          });
          continue;
        }
        const row = foundById.get(id);
        if (!row) { missing.push(tag); continue; }
        const status = typeof row.status === 'string' ? row.status : null;
        if (row.restricted === true) {
          resolved.push({
            hashtag: tag, id, title: '', status, progressPct: null,
            kind: kindOf(row), linked: false, restricted: true, deepLink: deepLink(id),
          });
          continue;
        }
        const h = healthByRef.get(String(id));
        resolved.push({
          hashtag: tag, id, title: h?.label ?? String(row.title ?? ''), status: h?.status ?? status,
          progressPct: h?.progressPct ?? null, kind: kindOf(row), linked: false, deepLink: deepLink(id),
        });
      }

      return {
        chatId,
        mode: 'resolve',
        resolved,
        missing,
        instruction: resolved.length
          ? `Resolved ${resolved.length} ticket(s). Use #hashtag in messages to tag them, then chats.dispatch_agent to direct a participant to work on a tagged item.`
          : 'No matching tickets found.',
      };
    },
  },

  // ---- AI Manager: coaching (chat → standing directive) ----
  // Turns a "coaching session" (the human telling the manager how to manage) into a
  // durable directive the background manager pass honors on every run — the chat-side
  // twin of the Manager tab's coaching box. Same store, so guidance given in chat and
  // guidance given on the tab are one list.
  { ...definitions['manager.coach'],
    run: async (ctx, a) => {
      const projectId = idArg(a.projectId, 'projectId');
      if (a.mode === 'task') {
        if (!ctx.env) throw new Error('task mode requires the worker runtime');
        const taskId = await createManagerCoachingTask(ctx.env, ctx.db, buildRuntimeService(ctx.env, ctx.db), {
          tenantId: ctx.tenantId, projectId, directive: str(a.directive), createdBy: ctx.userId ?? null,
        });
        if (taskId == null) throw new Error('could not create manager task');
        return { mode: 'task', taskId, directive: str(a.directive) };
      }
      const scopeProjectId = a.scope === 'tenant' ? null : projectId;
      const id = await addManagerDirective(ctx.db, {
        tenantId: ctx.tenantId, projectId: scopeProjectId, directive: str(a.directive),
        createdBy: ctx.userId ?? null, source: 'chat',
      });
      if (!id) throw new Error('directive is too short');
      return { mode: 'directive', id, scope: scopeProjectId == null ? 'tenant' : 'project', directive: str(a.directive) };
    },
  },
];
