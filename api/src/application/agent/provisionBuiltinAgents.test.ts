import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { BUILTIN_AGENTS, BUILTIN_AGENT_CATALOGUE } from './provisionBuiltinAgents';
import { listBuiltinTools } from '../llm/builtinMcpService';
import { BUILTIN_AGENT_AREAS, builtinAgentInSeat } from '@builderforce/agent-world/identity';
import { seatRoster } from '../kernel/TeamRoster';

/**
 * A PERSISTED PROMPT MAY NOT NAME A TOOL.
 *
 * `ide_agents.bio` is the agent's persona — it is compiled straight into the system
 * prompt by `resolveWorkforceModel`. Unlike every other prompt in this codebase it is
 * DATA: written once per tenant at provision time, then never touched by a deploy
 * (`provisionBuiltinAgents` skips a tenant that already has the agent). A tool name
 * baked into it therefore outlives every fix.
 *
 * That is not hypothetical. Migration 0376 wrote `manager.digest, manager.decisions,
 * manager.census, manager.policy` into every tenant's Manager row; the TypeScript seed
 * was later corrected to emit the advertised names and the stored rows kept reciting the
 * dead ones. Measured on project 11 / chat 86, 2026-07-28 (api 2026.7.172, served by
 * `xai-oauth/grok-4.3`): 7 model turns, 102 tools advertised, ZERO tool calls, the
 * manager answering "The tools required are manager.digest, manager.decisions,
 * manager.census and manager.policy" three questions in a row.
 *
 * `agentReplyPrompt.test.ts` guards the CODE prompts (they must name the advertised
 * name); this guards the persisted ones (they must name nothing at all, because there is
 * no name that stays correct in a row nobody rewrites). Repaired by migration 0379.
 */
describe('built-in agent personas', () => {
  const CATALOG_IDS = listBuiltinTools().map((t) => t.tool);

  it('name no catalog tool id — the row outlives the catalog', () => {
    for (const seed of BUILTIN_AGENTS) {
      for (const id of CATALOG_IDS) {
        expect(seed.bio, `${seed.kind} bio names '${id}'`).not.toContain(id);
      }
    }
  });

  it('name no ADVERTISED tool name either — a rename would strand it just the same', () => {
    for (const seed of BUILTIN_AGENTS) {
      expect(seed.bio, `${seed.kind} bio`).not.toMatch(/\bbuiltin_[a-z0-9_]+/i);
      expect(seed.bio, `${seed.kind} bio`).not.toMatch(/\bmcp__[a-z0-9_]+/i);
    }
  });

  /**
   * The Manager's persona is the one that must positively instruct ACTION: the failure
   * it shipped with was narration, and a persona that merely describes reading the
   * record leaves the model free to describe reading it.
   */
  it('tells the Manager to CALL its tools rather than describe them', () => {
    const manager = BUILTIN_AGENTS.find((a) => a.kind === 'manager');
    expect(manager).toBeDefined();
    expect(manager?.bio).toMatch(/CALLING the manager tools/);
    expect(manager?.bio).toMatch(/never by describing them/);
  });
});

/**
 * The seed and the migrations must agree, or a tenant's persona depends on WHEN it was
 * created: 0376 backfills existing tenants, 0379 repairs them, and the seed covers every
 * tenant made since. Three writers, one text.
 */
describe('Manager persona · seed ⇄ migration parity', () => {
  const migration = (file: string): string =>
    // `.href`, not the URL object: the global `URL` here is the DOM/undici one,
    // which is not assignable to node:url's `URL`. fileURLToPath accepts a string.
    readFileSync(fileURLToPath(new URL(`../../../migrations/${file}`, import.meta.url).href), 'utf8');

  const managerBio = BUILTIN_AGENTS.find((a) => a.kind === 'manager')?.bio ?? '';
  /** SQL doubles a single quote to escape it; the seed is plain TypeScript. */
  const asSql = (text: string): string => text.replace(/'/g, "''");

  it('0376 seeds exactly the persona the code seeds', () => {
    expect(migration('0376_manager_chat.sql')).toContain(asSql(managerBio));
  });

  it('0379 repairs an existing row to exactly that persona', () => {
    const sql = migration('0379_manager_persona_no_tool_names.sql');
    // The replacement clause the repair writes must be the clause the seed carries —
    // otherwise a repaired tenant and a new tenant run different managers.
    const clause = managerBio.slice(
      managerBio.indexOf('it READS ITS OWN RECORD'),
      managerBio.indexOf('results are missing.') + 'results are missing.'.length,
    );
    expect(clause.length).toBeGreaterThan(80);
    expect(sql).toContain(asSql(clause));
  });

  it('0379 targets both spellings that were ever persisted', () => {
    const sql = migration('0379_manager_persona_no_tool_names.sql');
    // Rows from 0376 carry the catalog ids; rows from the corrected seed (api
    // 2026.7.171+) carry the advertised names. Repairing only one leaves half the
    // tenants narrating.
    expect(sql).toContain('manager.digest for what finished today');
    expect(sql).toContain('builtin_manager_digest for what finished today');
  });
});

/**
 * The six PRD 20 §3 business seats (CMO, CFO, CRO, Recruiter, HR, CEO) that filled the
 * footer roster. Same rule as the Manager above, for the same reason: 0436 backfills
 * every existing tenant and the seed covers every tenant made since, so a drift between
 * them means a workspace's CFO depends on the week it was created.
 */
describe('seat personas · seed ⇄ migration 0436 parity', () => {
  const sql = readFileSync(
    fileURLToPath(new URL('../../../migrations/0436_remaining_seat_agents.sql', import.meta.url).href),
    'utf8',
  );
  const SEAT_KINDS = ['cmo', 'cfo', 'cro', 'recruiter', 'hr', 'ceo'];

  it.each(SEAT_KINDS)('0436 backfills exactly the %s persona the code seeds', (kind) => {
    const seed = BUILTIN_AGENTS.find((a) => a.kind === kind);
    expect(seed, `no seed for '${kind}'`).toBeDefined();
    expect(seed!.bio.length).toBeGreaterThan(100);
    expect(sql).toContain(seed!.bio.replace(/'/g, "''"));
    expect(sql).toContain(seed!.title.replace(/'/g, "''"));
    // The id is what makes the backfill idempotent against `provisionBuiltinAgents`:
    // both must write the SAME row, or a tenant ends up with two of the same seat.
    expect(sql).toContain(`'${seed!.idPrefix}' || t.id`);
  });

  /** Every teammate seat the footer lists must resolve to one of these kinds — the
   *  roster's map and this seed list are two halves of one fact. */
  it('covers every seat the roster maps to a built-in kind', () => {
    const seeded = new Set(BUILTIN_AGENTS.map((a) => a.kind));
    for (const { kind, seat } of BUILTIN_AGENT_AREAS.filter((agent) => agent.seat)) {
      expect(seeded, `seat '${seat}' maps to unseeded kind '${kind}'`).toContain(kind);
    }
  });

  it('regression: every seat of the team has a built-in agent with a persona of its own', () => {
    const personas = new Map(BUILTIN_AGENTS.map((seed) => [seed.kind, seed]));
    for (const { seat, domain } of seatRoster()) {
      const agent = builtinAgentInSeat(seat);
      expect(agent?.domain, `seat '${seat}' has no built-in agent in BUILTIN_AGENT_AREAS`).toBe(domain);
      const seed = personas.get(agent!.kind);
      expect(seed, `seat '${seat}' has no persona in BUILTIN_AGENTS`).toBeDefined();
      expect(seed!.bio.length, `seat '${seat}' needs a whole persona`).toBeGreaterThan(200);
      expect(seed!.title).not.toBe('');
      expect(seed!.skills.length).toBeGreaterThan(2);
    }
  });
});

describe('Counsel and Operations · seed ⇄ migration 1441 parity', () => {
  const sql = readFileSync(
    fileURLToPath(new URL('../../../migrations/1441_counsel_and_operations_agents.sql', import.meta.url).href),
    'utf8',
  );

  it.each(['counsel', 'operations'])('1441 backfills exactly the %s persona the code seeds', (kind) => {
    const seed = BUILTIN_AGENTS.find((a) => a.kind === kind)!;
    for (const text of [seed.bio, seed.title, JSON.stringify(seed.skills)]) expect(sql).toContain(text.replace(/'/g, "''"));
    expect(sql).toContain(`'${seed.idPrefix}' || t.id`);
  });
});

describe('Compliance Audit persona · seed ⇄ migration parity', () => {
  it('0403 backfills exactly the persona provisioned for new tenants', () => {
    const migration = readFileSync(
      fileURLToPath(new URL('../../../migrations/0403_builderforce_legal_v2_and_compliance_agent.sql', import.meta.url).href),
      'utf8',
    );
    const bio = BUILTIN_AGENTS.find((a) => a.kind === 'compliance_auditor')?.bio ?? '';
    expect(bio.length).toBeGreaterThan(100);
    expect(migration).toContain(bio.replace(/'/g, "''"));
  });
});

describe('the public built-in catalogue (marketplace Agents ▸ Built-in)', () => {
  it('is exactly the roster a new workspace receives, in the same order', () => {
    expect(BUILTIN_AGENT_CATALOGUE.map((a) => a.kind)).toEqual(BUILTIN_AGENTS.map((a) => a.kind));
  });

  it('carries no per-workspace id material — there is no single row to hire', () => {
    for (const entry of BUILTIN_AGENT_CATALOGUE) {
      expect(Object.keys(entry).sort()).toEqual(['bio', 'kind', 'name', 'skills', 'title']);
    }
  });
});
