import { named } from './named.js';
import { obj, S } from '../builtinToolSchema.js';

export const integrationsTools = named({
  'integrations.providers': {
    description: 'List external systems that can be connected/migrated, with which support the migration wizard (discovery).',
    parameters: obj({}),
    mutates: false,
  },
  'integrations.list': {
    description: 'List this workspace\'s integration credentials (no secrets), including whether each is enabled.',
    parameters: obj({}),
    mutates: false,
  },
  'integrations.create_credential': {
    description: 'Store an encrypted integration credential (e.g. connect Bitbucket with an access token). credentials is a provider-specific bag — e.g. Jira {email,apiToken}+baseUrl; GitHub/Bitbucket/GitLab {accessToken}; monday/ClickUp {token}.',
    parameters: obj({ provider: S, name: S, baseUrl: S, credentials: { type: 'object' } }, ['provider', 'name', 'credentials']),
    mutates: true,
  },
  'integrations.test': {
    description: 'Validate/test a stored integration credential by connecting to the provider. Returns { ok, message, projectCount? }.',
    parameters: obj({ credentialId: S }, ['credentialId']),
    mutates: true,
  },
  'migrations.start': {
    description: 'Start a migration run: discover an external system\'s projects, item types and users into staging (nothing is imported yet). mode: migrate (one-time) | sync (ongoing) | both.',
    parameters: obj({ provider: S, credentialId: S, mode: S }, ['provider', 'credentialId']),
    mutates: true,
  },
  'migrations.list': {
    description: 'List migration runs (history) for the workspace.',
    parameters: obj({}),
    mutates: false,
  },
  'migrations.get': {
    description: 'Get the full staging snapshot of a migration run (projects, item types, users, staged items).',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'migrations.set_mappings': {
    description: 'Set project (create/map/skip — map several external projects to the same BF project to COMBINE), item-type, user (invite/map/skip) and item-include mappings for a run.',
    parameters: obj({ id: S, projects: { type: 'array' }, types: { type: 'array' }, users: { type: 'array' }, items: { type: 'array' } }, ['id']),
    mutates: true,
  },
  'migrations.stage': {
    description: 'Pull the items for every non-skipped project into staging so they can be reviewed before import.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'migrations.commit': {
    description: 'Promote staged data into real projects/tasks/members and optional sync connections. Created artifacts retain run lineage and can be rolled back.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'migrations.rollback': {
    description: 'Atomically remove projects, tasks, and sync connections created by a completed migration. Pre-existing mapped projects and unrelated work are preserved.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
