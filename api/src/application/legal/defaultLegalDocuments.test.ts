import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BUILDERFORCE_PRIVACY_POLICY,
  BUILDERFORCE_TERMS_OF_USE,
  LEGAL_POLICY_VERSION,
  TERMS_DATA_RETENTION_SECTION,
  TERMS_OF_USE_VERSION,
} from './defaultLegalDocuments';
import { DEFAULT_PRICING_DOCUMENT } from '../tenant/pricingConfiguration';
import { buildPricingContract } from '../pricing/pricingContract';
import { renderPlanTokens } from './planTokens';

describe('BuilderForce legal policy v2', () => {
  it('contains no drafting placeholders and names the legal entity', () => {
    for (const document of [BUILDERFORCE_TERMS_OF_USE, BUILDERFORCE_PRIVACY_POLICY]) {
      expect(document).toContain('Fix Faster LLC');
      expect(document).toContain('BuilderForce.ai');
      expect(document).toContain('6513 Basswood Dr.');
      expect(document).toContain('Troy, MI 48098');
      expect(document).not.toMatch(/\[(your|company|application|insert|address)[^\]]*\]/i);
    }
  });

  it('records Michigan formation and governing law', () => {
    expect(BUILDERFORCE_TERMS_OF_USE).toContain('a Michigan limited liability company');
    expect(BUILDERFORCE_TERMS_OF_USE).toContain('laws of the State of Michigan');
    expect(BUILDERFORCE_PRIVACY_POLICY).toContain('a Michigan limited liability company');
  });

  it('preserves customer ownership and the no-sale/no-training commitments', () => {
    expect(BUILDERFORCE_TERMS_OF_USE).toMatch(/retain all right, title, and interest/i);
    expect(BUILDERFORCE_TERMS_OF_USE).toMatch(/do not sell Customer Content, chat history, or ideas/i);
    expect(BUILDERFORCE_PRIVACY_POLICY).toMatch(/prompts, chats, source code, files, ideas.*remain yours/i);
    expect(BUILDERFORCE_PRIVACY_POLICY).toMatch(/do not use Customer Content to train generalized AI models.*unless.*expressly opt in/i);
  });

  it('publishes the same material version through the migration', () => {
    const migration = readFileSync(
      fileURLToPath(new URL('../../../migrations/0403_builderforce_legal_v2_and_compliance_agent.sql', import.meta.url).href),
      'utf8',
    );
    expect(LEGAL_POLICY_VERSION).toBe('2.1.0');
    expect(migration).toContain("'2.1.0'");
    expect(migration).toContain('Terms of Use for BuilderForce.ai');
    expect(migration).toContain('Privacy Policy for BuilderForce.ai');
    expect(migration).toContain('a Michigan limited liability company');
    expect(migration).toContain('6513 Basswood Dr.');
    expect(migration).toContain('Troy, MI 48098');
    expect(migration).not.toMatch(/\[(your|company|application|insert|address)[^\]]*\]/i);
  });
});

describe('default Terms: data retention and storage limits (Terms 2.2.0)', () => {
  const migration = readFileSync(
    fileURLToPath(new URL('../../../migrations/1391_terms_data_retention_and_storage_limits.sql', import.meta.url).href),
    'utf8',
  );

  it('regression: a fresh environment publishes the same section migration 1391 adds, before section 11', () => {
    const sqlSection = migration.slice(migration.indexOf('$section$') + '$section$'.length, migration.indexOf('$section$;'))
      // A checkout with CRLF endings still compares equal: a template literal normalises them to LF.
      .replace(/\r\n/g, '\n');
    expect(TERMS_DATA_RETENTION_SECTION).toBe(sqlSection);
    expect(BUILDERFORCE_TERMS_OF_USE).toContain(TERMS_DATA_RETENTION_SECTION);
    expect(BUILDERFORCE_TERMS_OF_USE.indexOf('## 10A. Data retention and storage limits'))
      .toBeLessThan(BUILDERFORCE_TERMS_OF_USE.indexOf('## 11. Suspension and Termination'));
  });

  it('carries the plan render tokens, the 2.2.0 version line and a last-updated date', () => {
    for (const tier of ['free', 'pro', 'teams']) {
      expect(BUILDERFORCE_TERMS_OF_USE).toContain(`{{plan.${tier}.dataStorageBytesPerSeat}}`);
      expect(BUILDERFORCE_TERMS_OF_USE).toContain(`{{plan.${tier}.historyRetentionDays}}`);
    }
    expect(TERMS_OF_USE_VERSION).toBe('2.2.0');
    expect(BUILDERFORCE_TERMS_OF_USE).toContain(`**Version:** ${TERMS_OF_USE_VERSION}`);
    expect(BUILDERFORCE_TERMS_OF_USE).toContain('**Last updated:**');
  });

  it('renders every token from the plan contract', () => {
    const contract = buildPricingContract(
      { plans: DEFAULT_PRICING_DOCUMENT.plans, publishedAt: '2026-12-10T00:00:00.000Z' },
      { imageCredits: 0, videoSecondCredits: 0, typicalChatTurnCredits: 0 },
    );
    const rendered = renderPlanTokens(BUILDERFORCE_TERMS_OF_USE, contract);
    expect(rendered).not.toContain('{{plan.');
    expect(rendered).toMatch(/\| Free \| \d[\d.,]* (MB|GB) \| \d+ days \|/);
  });
});
