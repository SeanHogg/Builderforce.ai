import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');

describe('the agent inspector model picker', () => {
  it('regression: options come from the model catalog picker, not a hard-coded list', () => {
    const field = read('AgentModelField.tsx');
    expect(field).toContain("from '@/components/llm/ModelSelect'");
    expect(field).toContain('<ModelSelect');
    expect(field).not.toMatch(/<option/);
  });

  it('regression: no gpt-4o (or other model name) literal remains in the inspector', () => {
    for (const file of ['AgentModelField.tsx', 'kindDetailSections.tsx']) {
      expect(read(file)).not.toMatch(/gpt-4o|claude-3\.5-sonnet/);
    }
  });

  it('keeps the workspace default as the leading option, stored as auto', () => {
    const field = read('AgentModelField.tsx');
    expect(field).toContain("defaultLabel={t('modelAuto')}");
    expect(field).toContain("AGENT_MODEL_AUTO = 'auto'");
  });
});
