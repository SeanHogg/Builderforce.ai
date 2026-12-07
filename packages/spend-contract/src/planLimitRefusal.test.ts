import { describe, expect, it } from 'vitest';
import { PLAN_LIMIT_CODES, buildPlanLimitRefusal, isPlanLimitCode, isPlanLimitRefusal, planLimitCodeOfMessage } from './planLimitRefusal';

describe('planLimitRefusal contract', () => {
  it('names every code the wall can receive', () => {
    expect(PLAN_LIMIT_CODES).toEqual([
      'ai_credits_exhausted', 'container_minutes_exhausted', 'storage_cap_reached', 'byo_fee_unfunded',
      'api_balance_exhausted', 'api_key_budget_exceeded', 'plan_feature_unavailable', 'auto_window_exhausted',
      'daily_token_limit_reached', 'seat_spend_cap_reached', 'error_events_cap_reached', 'realtime_editor_limit_reached',
      'outbound_fetches_cap_reached', 'feedback_submissions_cap_reached',
    ]);
  });

  it('buildPlanLimitRefusal mirrors code into error', () => {
    const body = buildPlanLimitRefusal({ code: 'storage_cap_reached', plan: 'free', unit: 'bytes', used: 5, limit: 5, actions: ['manage_storage', 'upgrade'] });
    expect(body.error).toBe('storage_cap_reached');
    expect(body.code).toBe(body.error);
  });

  it('recognises a refusal body and rejects look-alikes', () => {
    expect(isPlanLimitRefusal(buildPlanLimitRefusal({ code: 'auto_window_exhausted', plan: 'pro', resetsAt: '2027-01-01T00:00:00Z', actions: ['upgrade'] }))).toBe(true);
    expect(isPlanLimitRefusal({ code: 'plan_limit_reached', actions: [] })).toBe(false);
    expect(isPlanLimitRefusal({ code: 'ai_credits_exhausted' })).toBe(false);
    expect(isPlanLimitRefusal(null)).toBe(false);
    expect(isPlanLimitCode('nope')).toBe(false);
  });
});

describe('planLimitCodeOfMessage', () => {
  it('reads a leading code and colon', () => {
    expect(planLimitCodeOfMessage('container_minutes_exhausted: The workspace has used its container minutes.')).toBe('container_minutes_exhausted');
    expect(planLimitCodeOfMessage('  ai_credits_exhausted:x')).toBe('ai_credits_exhausted');
  });

  it('reads a quoted JSON code fragment', () => {
    expect(planLimitCodeOfMessage('chat completion failed with HTTP 402: {"code":"storage_cap_reached","actions":[]}')).toBe('storage_cap_reached');
    expect(planLimitCodeOfMessage('{ "code" : "seat_spend_cap_reached" }')).toBe('seat_spend_cap_reached');
  });

  it('returns null for no message, an unrelated one, an unknown code, or a code only mentioned in prose', () => {
    expect(planLimitCodeOfMessage(null)).toBeNull();
    expect(planLimitCodeOfMessage(undefined)).toBeNull();
    expect(planLimitCodeOfMessage('')).toBeNull();
    expect(planLimitCodeOfMessage('Cloud execution could not start')).toBeNull();
    expect(planLimitCodeOfMessage('nope_exhausted: x')).toBeNull();
    expect(planLimitCodeOfMessage('the run hit container_minutes_exhausted earlier')).toBeNull();
  });
});
