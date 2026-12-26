import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { expect, it } from 'vitest';
import { ingestAgentKnowledge, loadAgentChunks } from '../agent/agentKnowledge';

it('regression: projectless agent knowledge follows active account owners and stays outside projects', async () => {
  const pg = new PGlite();
  try {
    const db = drizzle(pg) as never;
    const env = {} as never;
    await pg.exec(`
      CREATE TABLE ide_agents (id varchar(64) PRIMARY KEY, tenant_id integer, project_id bigint);
      CREATE TABLE tenant_members (tenant_id integer, user_id text, role text, is_active boolean);
      CREATE TABLE project_facts (tenant_id integer, project_id bigint NOT NULL, key text, content text,
        source text, origin text, expires_at timestamp, created_at timestamp, updated_at timestamp, superseded_by integer,
        id uuid DEFAULT gen_random_uuid(), importance real, origin_execution_id integer, origin_model text,
        origin_prompt_tokens integer, origin_completion_tokens integer, content_hash text, file_anchors jsonb,
        last_recalled_at timestamp, recall_count integer, embedding_1024 text, embedding_1024_fingerprint text,
        embedded_1024_at timestamp, embedding text, embedding_model text, embedded_at timestamp, embedding_1024_model text, created_by text);
      CREATE TABLE agent_knowledge_chunks (id text, source text, origin text, tenant_id integer, agent_id text, ordinal integer, chunk_text text,
        expires_at timestamp, created_at timestamp DEFAULT now());
      INSERT INTO ide_agents VALUES ('acct-a', 41, NULL), ('acct-b', 42, NULL), ('project', 41, 55);
      INSERT INTO tenant_members VALUES (41, 'one', 'owner', true), (41, 'two', 'owner', false),
        (41, 'three', 'developer', true), (42, 'four', 'owner', true);
      INSERT INTO agent_knowledge_chunks (tenant_id, agent_id, ordinal, chunk_text) VALUES
        (41,'acct-a',0,'first'), (42,'acct-a',1,'foreign'), (41,'project',0,'project text');
    `);
    const migration = readFileSync(new URL('../../../migrations/1433_account_agent_facts.sql', import.meta.url), 'utf8');
    await pg.exec('BEGIN; ' + migration + ' COMMIT;');
    const owners = async () => (await pg.query('SELECT owner_id, content FROM account_agent_fact_owners JOIN project_facts USING (tenant_id, account_agent_id, key)')).rows;
    expect(await owners()).toEqual([{ owner_id: 'one', content: 'first' }]);
    await pg.exec("UPDATE tenant_members SET is_active = NOT is_active WHERE tenant_id = 41 AND role = 'owner'");
    expect(await owners()).toEqual([{ owner_id: 'two', content: 'first' }]);
    expect(await loadAgentChunks(env, db, 42, 'acct-a')).toEqual([]);
    expect(await loadAgentChunks(env, db, 41, 'acct-a')).toEqual([{ id: 'agent:acct-a#000000', text: 'first' }]);
    const actor = { projectId: null, userId: 'two' };
    await expect(ingestAgentKnowledge(env, db, 41, 'acct-a', [], { ...actor, userId: 'one' })).rejects.toThrow();
    await ingestAgentKnowledge(env, db, 41, 'acct-a', [{ text: 'new version' }], actor);
    expect(await owners()).toEqual([{ owner_id: 'two', content: 'new version' }]);
    await pg.exec('BEGIN; ' + migration + ' COMMIT;');
    expect(await owners()).toEqual([{ owner_id: 'two', content: 'new version' }]);
    expect((await pg.query("SELECT chunk_text FROM agent_knowledge_chunks WHERE tenant_id=41 AND agent_id='acct-a'")).rows)
      .toEqual([{ chunk_text: 'new version' }]);
    await expect(pg.exec("INSERT INTO project_facts (tenant_id, account_agent_id, key, source) VALUES (42, 'acct-a', 'agent:acct-a#000002', 'agent-knowledge')")).rejects.toThrow();
    await ingestAgentKnowledge(env, db, 41, 'acct-a', [], actor);
    expect(await owners()).toEqual([]);
  } finally {
    await pg.close();
  }
}, 60000);
