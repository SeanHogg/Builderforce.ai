import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PLAN_LIMIT_CODES } from '@builderforce/spend-contract';
import { TENANT_BUDGET_CODES } from '@builderforce/learned-routing';

/**
 * Three places must agree on which refusals are a TENANT spending its own allowance or wallet (not a
 * model throttled): the plan-limit refusal contract's `PLAN_LIMIT_CODES` (`@builderforce/spend-contract`,
 * the codes every gate answers 402 with), the platform's `TENANT_BUDGET_CODES`
 * (`@builderforce/learned-routing`, what the failure classifiers read), and the SDK's `TOKEN_CAP_CODES`
 * (published standalone, so it mirrors the list). Set EQUALITY: a code added to the contract that the
 * classifiers do not know, or a retired name left in a list, fails here instead of silently reading as a
 * provider throttle (or never matching).
 */
const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string): string => readFileSync(resolve(here, relative), 'utf8');

function sdkTokenCapCodes(): Set<string> {
  const source = read('../../../../packages/sdk/src/application/classifyError.ts');
  const body = /const TOKEN_CAP_CODES[^=]*=\s*new Set\(\[([\s\S]*?)\]\)/.exec(source)?.[1] ?? '';
  return new Set([...body.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!));
}

describe('tenant-budget codes', () => {
  it("the SDK's TOKEN_CAP_CODES is exactly the platform's TENANT_BUDGET_CODES", () => {
    expect([...sdkTokenCapCodes()].sort()).toEqual([...TENANT_BUDGET_CODES].sort());
  });

  it('regression: the platform list is exactly the 402 plan-limit contract codes', () => {
    expect([...TENANT_BUDGET_CODES].sort()).toEqual([...PLAN_LIMIT_CODES].sort());
  });

  it('regression: no retired 429 token code is listed anywhere', () => {
    for (const retired of ['plan_token_limit_exceeded', 'plan_monthly_token_limit_exceeded', 'member_spend_cap_exceeded', 'premium_daily_cap_exceeded', 'image_credit_limit_exceeded', 'video_credit_limit_exceeded', 'agent_host_token_limit_exceeded', 'claw_token_limit_exceeded']) {
      expect(TENANT_BUDGET_CODES, retired).not.toContain(retired);
      expect(sdkTokenCapCodes().has(retired), retired).toBe(false);
    }
  });
});
