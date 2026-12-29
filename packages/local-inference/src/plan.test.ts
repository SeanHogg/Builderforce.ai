import { describe, expect, it, vi } from 'vitest';
import { residencyOf, type CatalogView } from '@builderforce/model-catalog';
import {
  LocalFirstUnavailableError,
  localCatalogView,
  localFirstPlan,
  runLocalFirst,
  type LocalFirstAttempt,
  type LocalFirstAttemptRecord,
  type LocalRuntimeProbe,
} from './index.js';

/**
 * Local first, failover to cloud. The plan decides WHO may try (a tool turn never goes
 * to a model that cannot call tools); the runner decides WHEN trying again is safe (only
 * before the user saw output, and never after a Stop).
 */

const SYNAPSE: LocalRuntimeProbe = {
  provider: 'bfi-serve',
  endpoint: { baseUrl: 'http://127.0.0.1:11435', token: 'k' },
  reachable: true,
  models: [{ ref: 'local/bfi-serve/qwen3-8b', provider: 'bfi-serve', model: 'qwen3-8b', tools: true }],
};
const OLLAMA: LocalRuntimeProbe = {
  provider: 'ollama',
  endpoint: { baseUrl: 'http://127.0.0.1:11434' },
  reachable: true,
  models: [
    { ref: 'local/ollama/gemma:2b', provider: 'ollama', model: 'gemma:2b' },
    { ref: 'local/ollama/qwen3:8b', provider: 'ollama', model: 'qwen3:8b', tools: true, contextTokens: 8_000 },
  ],
};
const BFI: LocalRuntimeProbe = {
  provider: 'bfi',
  endpoint: { baseUrl: 'http://bfi.local' },
  reachable: true,
  models: [
    { ref: 'local/bfi/bonsai-mini', provider: 'bfi', model: 'bonsai-mini', tools: true, contextTokens: 1_000 },
    { ref: 'local/bfi/bonsai', provider: 'bfi', model: 'bonsai', tools: true, contextTokens: 8_000 },
  ],
};
const BROWSER: LocalRuntimeProbe = {
  provider: 'browser',
  endpoint: { baseUrl: 'http://browser.local' },
  reachable: true,
  models: [{ ref: 'local/browser/gemini-nano', provider: 'browser', model: 'gemini-nano', tools: false, contextTokens: 6_000 }],
};
const CHAT = { agentic: false, inputTokens: 1_000, outputTokens: 800 };
const TOOL_TURN = { agentic: true, inputTokens: 1_000, outputTokens: 800 };

const refs = (plan: LocalFirstAttempt[]): string[] => plan.map((a) => (a.kind === 'local' ? a.ref : `cloud:${a.model ?? 'auto'}`));

describe('localFirstPlan', () => {
  it('tries one capable local model, in registry rank, then the cloud', () => {
    expect(refs(localFirstPlan({ probes: [SYNAPSE, BFI], workload: CHAT, cloud: {} }))).toEqual([
      'local/bfi/bonsai',
      'cloud:auto',
    ]);
    expect(
      refs(localFirstPlan({ probes: [SYNAPSE, BFI], workload: CHAT, cloud: { model: 'x' }, maxLocalAttempts: 3 })),
    ).toEqual(['local/bfi/bonsai', 'local/bfi-serve/qwen3-8b', 'cloud:x']);
  });

  it('tries a third-party server (Ollama) last — after our engines, but still locally', () => {
    expect(refs(localFirstPlan({ probes: [OLLAMA], workload: CHAT, cloud: {} }))).toEqual(['local/ollama/gemma:2b', 'cloud:auto']);
    expect(refs(localFirstPlan({ probes: [OLLAMA, SYNAPSE], workload: TOOL_TURN, cloud: {}, maxLocalAttempts: 5 }))).toEqual([
      'local/bfi-serve/qwen3-8b',
      'local/ollama/qwen3:8b',
      'cloud:auto',
    ]);
    expect(refs(localFirstPlan({ probes: [OLLAMA, BROWSER], workload: CHAT, cloud: null, maxLocalAttempts: 5 }))).toEqual([
      'local/browser/gemini-nano',
      'local/ollama/gemma:2b',
      'local/ollama/qwen3:8b',
    ]);
  });

  it('prefers compatible BFI engines before WebLLM and respects explicit preferences', () => {
    const webllm: LocalRuntimeProbe = {
      provider: 'webllm',
      endpoint: { baseUrl: 'http://webllm.local' },
      reachable: true,
      models: [{ ref: 'local/webllm/hermes', provider: 'webllm', model: 'hermes', tools: true, contextTokens: 8_000 }],
    };
    expect(refs(localFirstPlan({ probes: [SYNAPSE, webllm, BFI], workload: TOOL_TURN, cloud: null, maxLocalAttempts: 3 }))).toEqual([
      'local/bfi/bonsai', 'local/bfi-serve/qwen3-8b', 'local/webllm/hermes',
    ]);
    expect(refs(localFirstPlan({ probes: [SYNAPSE, webllm, BFI], workload: TOOL_TURN, cloud: null, preferred: 'local/bfi-serve/qwen3-8b' }))).toEqual([
      'local/bfi-serve/qwen3-8b',
    ]);
  });

  it('never hands a tool turn to a model whose tool support is unknown', () => {
    const untooled: LocalRuntimeProbe = {
      ...BFI,
      provider: 'webllm',
      models: [{ ref: 'local/webllm/llama', provider: 'webllm', model: 'llama', contextTokens: 8_000 }],
    };
    expect(refs(localFirstPlan({ probes: [untooled, BFI], workload: TOOL_TURN, cloud: {}, maxLocalAttempts: 5 }))).toEqual([
      'local/bfi/bonsai',
      'cloud:auto',
    ]);
  });

  it('skips a model whose reported window cannot hold the call', () => {
    const big = { agentic: true, inputTokens: 7_500, outputTokens: 800 };
    expect(refs(localFirstPlan({ probes: [BFI], workload: big, cloud: {} }))).toEqual(['cloud:auto']);
  });

  it('honours a preferred local ref when it is capable', () => {
    expect(
      refs(localFirstPlan({ probes: [SYNAPSE, BFI], workload: CHAT, cloud: {}, preferred: 'local/bfi-serve/qwen3-8b' })),
    ).toEqual(['local/bfi-serve/qwen3-8b', 'cloud:auto']);
  });

  it("takes the browser's built-in model for a chat turn, after the installed runtimes", () => {
    expect(refs(localFirstPlan({ probes: [BROWSER], workload: CHAT, cloud: {} }))).toEqual([
      'local/browser/gemini-nano',
      'cloud:auto',
    ]);
    expect(refs(localFirstPlan({ probes: [BROWSER, SYNAPSE], workload: CHAT, cloud: {} }))).toEqual([
      'local/bfi-serve/qwen3-8b',
      'cloud:auto',
    ]);
  });

  it("never hands the browser's built-in model a tool turn or an oversized one", () => {
    expect(refs(localFirstPlan({ probes: [BROWSER], workload: TOOL_TURN, cloud: {} }))).toEqual(['cloud:auto']);
    const long = { agentic: false, inputTokens: 5_800, outputTokens: 800 };
    expect(refs(localFirstPlan({ probes: [BROWSER], workload: long, cloud: {} }))).toEqual(['cloud:auto']);
  });

  it('never plans a built-in model that is only downloadable — a later ready runtime gets the slot', () => {
    const pending: LocalRuntimeProbe = {
      ...BROWSER,
      models: BROWSER.models.map((m) => ({ ...m, state: 'downloadable' as const })),
    };
    expect(refs(localFirstPlan({ probes: [pending], workload: CHAT, cloud: {} }))).toEqual(['cloud:auto']);
    expect(refs(localFirstPlan({ probes: [pending, OLLAMA], workload: CHAT, cloud: {} }))).toEqual([
      'local/ollama/gemma:2b',
      'cloud:auto',
    ]);
  });

  it('ignores unreachable and hosted runtimes, and plans local-only without a cloud', () => {
    const down = { ...SYNAPSE, reachable: false };
    const kimi: LocalRuntimeProbe = {
      provider: 'kimi-code',
      endpoint: { baseUrl: 'https://api.kimi.com/coding/v1' },
      reachable: true,
      models: [{ ref: 'local/kimi-code/k3', provider: 'kimi-code', model: 'k3', tools: true }],
    };
    expect(refs(localFirstPlan({ probes: [down, kimi, BFI], workload: CHAT, cloud: null }))).toEqual([
      'local/bfi/bonsai',
    ]);
    expect(localFirstPlan({ probes: [down, kimi], workload: CHAT, cloud: null })).toEqual([]);
  });

  // Hybrid uses a connected subscription only this machine can reach (Kimi) the way the
  // gateway uses the tenant's other accounts: after this device, before the cloud.
  it('tries a connected account after the device and before the cloud', () => {
    const kimi = { ref: 'local/kimi-code/k3', provider: 'kimi-code' as const, model: 'k3', endpoint: { baseUrl: 'https://api.kimi.ai/coding/v1' } };
    expect(refs(localFirstPlan({ probes: [SYNAPSE], accounts: [kimi], workload: TOOL_TURN, cloud: {} }))).toEqual([
      'local/bfi-serve/qwen3-8b',
      'local/kimi-code/k3',
      'cloud:auto',
    ]);
    expect(refs(localFirstPlan({ probes: [], accounts: [kimi], workload: TOOL_TURN, cloud: {} }))).toEqual(['local/kimi-code/k3', 'cloud:auto']);
    expect(refs(localFirstPlan({ probes: [], accounts: [kimi], workload: TOOL_TURN, cloud: null }))).toEqual(['local/kimi-code/k3']);
  });

  // The tenant's order for the role decides: a `trail` account (another provider leads) goes
  // after the cloud, its fallback; a `lead` one before it. The attempt carries no placement.
  it('puts a trailing account after the cloud and a leading one before it', () => {
    const lead = { ref: 'local/kimi-code/k3', provider: 'kimi-code' as const, model: 'k3', endpoint: { baseUrl: 'https://a' }, placement: 'lead' as const };
    const trail = { ref: 'local/kimi-code/kimi-for-coding', provider: 'kimi-code' as const, model: 'kimi-for-coding', endpoint: { baseUrl: 'https://b' }, placement: 'trail' as const };
    const plan = localFirstPlan({ probes: [SYNAPSE], accounts: [trail, lead], workload: TOOL_TURN, cloud: {} });
    expect(refs(plan)).toEqual(['local/bfi-serve/qwen3-8b', 'local/kimi-code/k3', 'cloud:auto', 'local/kimi-code/kimi-for-coding']);
    expect(plan.some((a) => 'placement' in a)).toBe(false);
  });

  // Account-first funding (the order's `freeFirst: false`): the plan pool comes LAST, so the
  // trailing account is reached before it — not stranded behind a pool that never fails.
  describe('accountFirst', () => {
    const lead = { ref: 'local/kimi-code/k3', provider: 'kimi-code' as const, model: 'k3', endpoint: { baseUrl: 'https://a' }, placement: 'lead' as const };
    const trail = { ref: 'local/kimi-code/kimi-for-coding', provider: 'kimi-code' as const, model: 'kimi-for-coding', endpoint: { baseUrl: 'https://b' }, placement: 'trail' as const };
    const legs = (plan: LocalFirstAttempt[]): string[] =>
      plan.map((a) => (a.kind === 'local' ? a.ref : `cloud:${a.routingMode ?? 'call'}`));

    it('device → lead → cloud over the other accounts (byo_pool) → trail → cloud as given', () => {
      const plan = localFirstPlan({ probes: [SYNAPSE], accounts: [trail, lead], workload: TOOL_TURN, cloud: {}, accountFirst: true });
      expect(legs(plan)).toEqual(['local/bfi-serve/qwen3-8b', 'local/kimi-code/k3', 'cloud:byo_pool', 'local/kimi-code/kimi-for-coding', 'cloud:call']);
      // The accounts-only leg names no model: it is the tenant's accounts, not a pick.
      expect(plan[2]).toEqual({ kind: 'cloud', routingMode: 'byo_pool' });
    });

    it('changes nothing without a trailing account, or without a cloud', () => {
      expect(legs(localFirstPlan({ probes: [], accounts: [lead], workload: TOOL_TURN, cloud: {}, accountFirst: true }))).toEqual(['local/kimi-code/k3', 'cloud:call']);
      expect(legs(localFirstPlan({ probes: [], accounts: [trail], workload: TOOL_TURN, cloud: null, accountFirst: true }))).toEqual(['local/kimi-code/kimi-for-coding']);
    });

    it('free first (absent or false) keeps the trailing account after the one cloud leg', () => {
      expect(legs(localFirstPlan({ probes: [], accounts: [trail], workload: TOOL_TURN, cloud: {}, accountFirst: false }))).toEqual(['cloud:call', 'local/kimi-code/kimi-for-coding']);
    });
  });
});

describe('localCatalogView', () => {
  const base: CatalogView = {
    vendorOf: (m) => (m === 'sonnet' ? 'anthropic' : 'kimi'),
    tierOf: (m) => (m === 'sonnet' ? 'PREMIUM' : undefined),
    priceOf: (m) => (m === 'sonnet' ? { input: 3e-6, output: 15e-6 } : undefined),
  };
  const view = localCatalogView(base);

  it('makes an on-device ref local, free and its own vendor', () => {
    expect(residencyOf(view, 'local/bfi-serve/qwen3-8b')).toBe('local');
    expect(view.tierOf('local/ollama/qwen3:8b')).toBe('FREE');
    expect(view.vendorOf('local/ollama/qwen3:8b')).toBe('local/ollama');
    expect(view.priceOf?.('local/ollama/qwen3:8b')).toBeUndefined();
  });

  it('leaves cloud models and the hosted Kimi runtime to the base view', () => {
    expect(residencyOf(view, 'sonnet')).toBe('cloud');
    expect(view.tierOf('sonnet')).toBe('PREMIUM');
    expect(residencyOf(view, 'local/kimi-code/k3')).toBe('cloud');
    expect(view.vendorOf('local/kimi-code/k3')).toBe('kimi');
  });
});

describe('runLocalFirst', () => {
  const plan = localFirstPlan({ probes: [SYNAPSE], workload: CHAT, cloud: {} });

  it('serves from local when it answers', async () => {
    const run = vi.fn(async (a: LocalFirstAttempt) => a.kind);
    const out = await runLocalFirst(plan, run);
    expect(out.result).toBe('local');
    expect(out.attempts.map((r) => r.outcome)).toEqual(['served']);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('fails over to the cloud when local fails before any output, and records both', async () => {
    const seen: LocalFirstAttemptRecord[] = [];
    const out = await runLocalFirst(
      plan,
      async (a) => {
        if (a.kind === 'local') throw new Error('local_unreachable');
        return 'cloud-answer';
      },
      { onAttempt: (r) => seen.push(r) },
    );
    expect(out.result).toBe('cloud-answer');
    expect(out.served.kind).toBe('cloud');
    expect(seen.map((r) => [r.attempt.kind, r.outcome, r.detail])).toEqual([
      ['local', 'failed', 'local_unreachable'],
      ['cloud', 'served', undefined],
    ]);
  });

  it('fails over on an empty answer (a refusal), but accepts it from the last attempt', async () => {
    const out = await runLocalFirst(plan, async (a) => (a.kind === 'local' ? '' : ''), { accept: (r) => r.length > 0 });
    expect(out.attempts.map((r) => r.outcome)).toEqual(['refused', 'served']);
  });

  it('never fails over once output reached the user', async () => {
    const run = vi.fn(async (_a: LocalFirstAttempt, commit: () => void) => {
      commit();
      throw new Error('stream_cut');
    });
    await expect(runLocalFirst(plan, run)).rejects.toThrow('stream_cut');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('never fails over a Stop', async () => {
    const abort = new AbortController();
    const run = vi.fn(async () => {
      abort.abort();
      throw new Error('aborted');
    });
    await expect(runLocalFirst(plan, run, { signal: abort.signal })).rejects.toThrow('aborted');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("rethrows the LAST attempt's own error, unwrapped, so the host's error mapping still applies", async () => {
    const planLimit = Object.assign(new Error('plan_limit'), { status: 402 });
    await expect(
      runLocalFirst(plan, async (a) => {
        throw a.kind === 'local' ? new Error('local_down') : planLimit;
      }),
    ).rejects.toBe(planLimit);
  });

  it('refuses an empty plan with a typed error', async () => {
    await expect(runLocalFirst([], async () => 'x')).rejects.toBeInstanceOf(LocalFirstUnavailableError);
  });
});
