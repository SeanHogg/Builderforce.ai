import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const chatsTools = named({
  'brain.list': {
    description: 'List Brain chats, optionally filtered by project.',
    parameters: obj({ projectId: N, limit: N }),
    mutates: false,
  },
  'brain.get': {
    description: 'Get a Brain chat by id.',
    parameters: obj({ id: N }, ['id']),
    mutates: false,
  },
  'brain.create': {
    description: 'Create a new Brain chat.',
    parameters: obj({ title: S, projectId: N }),
    mutates: true,
  },
  'brain.update': {
    description: 'Rename a Brain chat or move it to a project.',
    parameters: obj({ id: N, title: S, projectId: N }, ['id']),
    mutates: true,
  },
  'brain.delete': {
    description: 'Archive a Brain chat.',
    parameters: obj({ id: N }, ['id']),
    mutates: true,
  },
  'chats.get_messages': {
    description: "Read a Brain chat's message transcript (role + content, in order). Use to REVIEW a conversation's history — e.g. before deciding which chats to merge/consolidate, or to see what a chat produced.",
    parameters: obj({ chatId: N, limit: N }, ['chatId']),
    mutates: false,
  },
  'chats.list_tickets': {
    description: "List the work items (portfolio/objective/initiative/roadmap/spec/epic/gap/task) a Brain chat is tied to, each with a health summary (% done). Use to show a chat's ticket status. A chat can carry 100+ links, so pass `openOnly` to get just the work still owed — that is the right call for \"what is left?\", rather than reading the full list and classifying it yourself. `openOnly` keeps anything not in the closed class (done/cancelled/archived), and KEEPS links whose ticket no longer exists, since deleted work is unresolved rather than finished. The result is always { tickets, total, matched, hasMore } (every link when no `limit` is given) — check `hasMore` before treating the page as the whole set.",
    parameters: obj({ chatId: N, status: S, kind: S, openOnly: { type: 'boolean' }, limit: N, offset: N }, ['chatId']),
    mutates: false,
  },
  'chats.link_ticket': {
    mutates: true,
  },
  'chats.unlink_ticket': {
    description: 'Remove a chat ↔ ticket link.',
    parameters: obj({ chatId: N, kind: S, ref: S }, ['chatId', 'kind', 'ref']),
    mutates: true,
  },
  'chats.ticket_lineage': {
    description: 'List every Brain chat that references a work item — the lineage (which conversations shaped it, and which SPAWNED it). kind/ref identify the ticket.',
    parameters: obj({ kind: S, ref: S }, ['kind', 'ref']),
    mutates: false,
  },
  'chats.consolidate': {
    description: 'Merge one or more source Brain chats INTO a target chat: source messages are appended in time order, their ticket links + agent invites move to the target, and each source is archived and redirected to the target (so any ticket still resolves to the one surviving chat). Use to de-duplicate scattered conversations about the same work.',
    parameters: obj({ targetChatId: N, sourceChatIds: { type: 'array', items: N } }, ['targetChatId', 'sourceChatIds']),
    mutates: true,
  },
  'chats.list_agents': {
    description: 'List the agents invited into a Brain chat, each with the name a human would recognise. These are the people this chat\'s work belongs to — dispatch to them by their agentRef rather than doing their work yourself.',
    parameters: obj({ chatId: N }, ['chatId']),
    mutates: false,
  },
  'chats.runs': {
    description: "Every execution started against a ticket this chat links, newest first — the agent that actually RAN it, the run status, whether it produced anything, and `submittedBy`: WHICH pathway started it (`user:<id>` = a human pressed Run, `system:lane-auto` = board autonomy, `system:coordinator` = the manager's pass). Use it to tell 'the work is running' from 'the work was filed and nobody started it' — an empty result on a chat that has agents and linked tickets means nothing was ever dispatched, not that the runtime failed. Each run also names WHERE it executed — `executor` is 'durable' (the one cloud runtime) or 'github_actions', and `sandbox` says what served its shell: 'container' or 'actions' (a real shell and working tree, so the run could build/type-check/test) or 'none' (it edited over the git API and provably could NOT build); `hostName` names an on-prem machine instead. A chat whose runs all had sandbox 'none' produced code nothing compiled.",
    parameters: obj({ chatId: N, limit: N }, ['chatId']),
    mutates: false,
  },
  'chats.post_to_brain': {
    description: 'Post a concise progress update, blocker, or final result back into the Brain chat that launched this cloud run. The originating chat is supplied by the runtime and cannot be changed by the agent.',
    parameters: obj({ content: S }, ['content']),
    mutates: true,
  },
  'chats.invite_agent': {
    description: 'Invite an agent into a Brain chat as a participant (agentRef = cloud agent id / workforce ref). Once invited it can be tagged to take action; use chats.dispatch_agent to have it execute a linked ticket.',
    parameters: obj({ chatId: N, agentRef: S, agentKind: S, role: S }, ['chatId', 'agentRef']),
    mutates: true,
  },
  'chats.dispatch_agent': {
    mutates: true,
  },
  'chats.execute_as_agent': {
    description: "Carry out the user's instruction in YOUR OWN RUNTIME — your clone of the repository, your shell and your git — rather than in this reply, which has none of them. Steers your live run on one of this chat's tickets, resumes a paused one, or starts a follow-up run on the SAME ticket branch your previous run left its changes on (so 'merge and push', 'run the tests', 'fix the failing build' act on your actual work); with no prior run it starts the linked ticket on you with the instruction as its first step. Pass the instruction VERBATIM. Returns what happened (steered / resumed / rerun / started, with the execution id) or awaiting_approval — report that to the user; never answer that you lack a git or file tool.",
    parameters: obj({ chatId: N, directive: S, taskId: N }, ['chatId', 'directive']),
    mutates: true,
  },
  'chats.resolve_hashtag': {
    description:
      'Resolve #hashtag ticket references in a chat. Pass chatId and optionally a message/text containing #N tags (e.g. "#2395 fix this" or just "2395"). '
      + 'Returns the matching tickets from the chat\'s linked items (and any project-scoped ticket found by id), each with id, title, status, progressPct and a deep-link path. '
      + 'Use this when a user types #123 to show the tagged item, direct a participant to it, or decide which ticket to dispatch. '
      + 'With no hashtag text, returns ALL tickets linked to the chat (same as chats.list_tickets) — the picker surface for "what can I tag?".',
    parameters: obj({ chatId: N, text: S, projectId: N }, ['chatId']),
    mutates: false,
  },
  'manager.coach': {
    description: "Coach the AI Manager. mode='directive' (default) gives STANDING direction it honors on every backlog pass — e.g. 'focus the payments epic', 'hold merges on release/* until QA signs off' (scope='tenant' applies to EVERY project the manager runs; default 'project' applies to the given projectId only). mode='task' instead hands the manager ONE discrete task to execute once (owned by the designated manager, e.g. 'reorganize the payments epic and rank its backlog'). Use directive for how-to-manage guidance, task for a concrete one-off job.",
    parameters: obj({ projectId: N, directive: S, scope: { type: 'string', enum: ['project', 'tenant'] }, mode: { type: 'string', enum: ['directive', 'task'] } }, ['projectId', 'directive']),
    mutates: true,
  },
});
