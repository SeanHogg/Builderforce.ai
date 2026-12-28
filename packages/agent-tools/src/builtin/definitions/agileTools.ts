import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const agileTools = named({
  'governance_soc2.list_controls': {
    description: 'List SOC 2 controls and their status.',
    parameters: obj({}),
    mutates: false,
  },
  'governance_soc2.patch_control': {
    description: 'Update a SOC 2 control (status/owner/notes). status: not_started|in_progress|ready|out_of_scope.',
    parameters: obj({ id: S, status: { type: 'string', enum: ['not_started', 'in_progress', 'ready', 'out_of_scope'] }, ownerId: S, notes: S }, ['id']),
    mutates: true,
  },
  'governance_soc2.add_evidence': {
    description: 'Attach evidence to a SOC 2 control (verified via the parent control, tenant+segment-scoped).',
    parameters: obj({ id: S, title: S, evidenceType: S, url: S, note: S }, ['id', 'title', 'evidenceType']),
    mutates: true,
  },
  'poker.list_sessions': {
    description: 'List planning-poker sessions.',
    parameters: obj({}),
    mutates: false,
  },
  'poker.create_session': {
    description: 'Create a planning-poker session. votingSystem: fibonacci|t_shirt|powers_of_2 (default fibonacci).',
    parameters: obj({ name: S, votingSystem: S }, ['name']),
    mutates: true,
  },
  'poker.get_session': {
    description: 'Get a poker session (with its stories).',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'poker.add_story': {
    description: 'Add a story to a poker session.',
    parameters: obj({ sessionId: S, title: S, description: S }, ['sessionId', 'title']),
    mutates: true,
  },
  'poker.vote': {
    description: 'Cast a vote on a story (system user). One vote per story is kept (upsert by story).',
    parameters: obj({ storyId: S, value: S }, ['storyId', 'value']),
    mutates: true,
  },
  'poker.reveal': {
    description: 'Reveal all votes on a story.',
    parameters: obj({ storyId: S }, ['storyId']),
    mutates: true,
  },
  'retro.list': {
    description: 'List retrospectives.',
    parameters: obj({}),
    mutates: false,
  },
  'retro.create': {
    description: 'Create a retrospective. template: start_stop_continue|mad_sad_glad|4ls (default start_stop_continue).',
    parameters: obj({ name: S, template: S }, ['name']),
    mutates: true,
  },
  'retro.get': {
    description: 'Get a retrospective (with its items).',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'retro.add_item': {
    description: 'Add an item to a retrospective (category matches the template column, e.g. start/stop/continue).',
    parameters: obj({ retroId: S, category: S, content: S }, ['retroId', 'category', 'content']),
    mutates: true,
  },
  'board_connections.list': {
    description: 'List external board connections (Jira/GitHub PM sync), optionally by project.',
    parameters: obj({ projectId: N }),
    mutates: false,
  },
  'board_connections.create': {
    description: 'Create an external board connection on a project.',
    parameters: obj({ projectId: N, provider: S, credentialId: S, externalBoardId: S }, ['projectId', 'provider']),
    mutates: true,
  },
  'board_connections.update': {
    description: 'Update an external board connection (status/externalBoardId).',
    parameters: obj({ id: S, status: S, externalBoardId: S }, ['id']),
    mutates: true,
  },
  'board_connections.remove': {
    description: 'Delete an external board connection.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
