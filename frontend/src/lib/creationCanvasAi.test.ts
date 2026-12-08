import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '@/i18n/messages/en.json';
import { canvasNoticesFrom, type CanvasNoticeTranslator } from './canvasNotices';
import { MAX_INTERRUPTED_TURN_RECOVERIES } from './canvasAiTurnBudget';

const mocks = vi.hoisted(() => ({
  streamChatCompletion: vi.fn(),
  ensureGuestToken: vi.fn(async () => true),
  runBrowserRuntimeTool: vi.fn(),
}));

vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  fetchMcpToolEntries: vi.fn(async () => []),
  mcpActionsFrom: vi.fn(() => []),
  streamChatCompletion: mocks.streamChatCompletion,
  // The mocked configs carry no `stream`, so every round trip reaches the mocked streamer
  // with the request (transport included) exactly as the runner built it.
  resolveBrainStream: (config: { stream?: unknown }) => config.stream ?? mocks.streamChatCompletion,
}));
vi.mock('@/lib/brain/runtime', () => ({ brainConfig: { transport: {} } }));
vi.mock('@/lib/brain/guestRuntime', () => ({ guestBrainConfig: { transport: {} } }));
vi.mock('@/lib/guestRoomApi', () => ({ ensureGuestToken: mocks.ensureGuestToken }));
// The browser executor of the `runtime.*` tools — the seam a browser run is reached through.
vi.mock('@/lib/runTarget/runtimeTools/browserRuntimeTools', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/runTarget/runtimeTools/browserRuntimeTools')>()),
  runBrowserRuntimeTool: mocks.runBrowserRuntimeTool,
}));

const { runCreationCanvasAi } = await import('./creationCanvasAi');
const { StreamInterruptedError, RepetitionLoopError, TOOLS_UNSUPPORTED, brainRequestError } = await import('@seanhogg/builderforce-brain-embedded');
const { modelRefusalAction } = await import('@/components/creation-canvas/brainTurn/modelRefusal');
// The budgets and the typed outcomes are their own modules — a turn's spending
// limits and the two ways it can end without failing change for reasons the loop
// does not. Imported statically because neither reaches a transport.
const {
  CANVAS_BUILD_RESPONSE_TOKENS, BUILD_NOT_AUTHORED_DIRECTIVE, CANVAS_TOOL_LIMIT, CANVAS_STREAM_IDLE_MS,
} = await import('./canvasAiTurnBudget');
const { DEFAULT_TOOL_FAILURE_STREAK } = await import('@builderforce/agent-loop');
const { CanvasRunAbortedError, isCanvasRunAborted } = await import('./canvasAiErrors');

/**
 * Runtime notices come from the CATALOG now, not from string literals in the runner, so
 * the suite binds the real `en.json` rather than restating the English. A missing key or
 * a broken ICU message therefore fails here instead of reaching a user.
 */
const translateNotice = createTranslator({ locale: 'en', messages: en as never, namespace: 'creationCanvas.notice' as never });
const NOTICES = canvasNoticesFrom(((key, values) => translateNotice(key as never, values as never)) as CanvasNoticeTranslator);
const runTurn = (options: Omit<Parameters<typeof runCreationCanvasAi>[0], 'notices'>) =>
  runCreationCanvasAi({ ...options, notices: NOTICES });

describe('runCreationCanvasAi', () => {
  beforeEach(() => {
    mocks.streamChatCompletion.mockReset();
    mocks.ensureGuestToken.mockResolvedValue(true);
  });

  it('executes a guest canvas tool call and distinguishes LLM from Evermind', async () => {
    const run = vi.fn(() => ({ ok: true, proposed: true }));
    mocks.streamChatCompletion
      .mockResolvedValueOnce({
        text: '',
        toolCalls: [{ id: 'call-1', name: 'canvas_add_object', args: JSON.stringify({ kind: 'llm', title: 'New LLM' }) }],
      })
      .mockResolvedValueOnce({ text: 'I proposed a new LLM for review.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'build a new LLM',
      guestTurnId: 'user-submit-1',
      canvasSnapshot: '{"objects":[]}',
      persistence: 'local',
      canvasActions: [{
        name: 'canvas_add_object',
        description: 'Add an object',
        parameters: { type: 'object' },
        mutates: true,
        run,
      }],
    });

    expect(run).toHaveBeenCalledWith({ kind: 'llm', title: 'New LLM' });
    expect(answer).toBe('I proposed a new LLM for review.');
    const firstRequest = mocks.streamChatCompletion.mock.calls[0][0];
    const secondRequest = mocks.streamChatCompletion.mock.calls[1][0];
    expect(firstRequest.metadata.guestTurnId).toBe('user-submit-1');
    expect(secondRequest.metadata.guestTurnId).toBe('user-submit-1');
    expect(firstRequest.metadata.guestTurnInput).toBe('build a new LLM');
    expect(secondRequest.metadata.guestTurnInput).toBe('build a new LLM');
    // The canvas action PLUS the three research tools a logged-out board gets in place
    // of the tenant MCP catalog. Without them the system prompt names tools the guest
    // model was never given, and "research X and chart it" answers from memory.
    //
    // Only the PREFIX is asserted. The career pack that follows is served by
    // `/api/guest/career/tools`, and re-typing a server-owned list here is the
    // two-hand-written-lists defect `guestCareerActions.ts` documents — it is also what
    // made this expectation stale (and this whole file red) when that pack landed.
    const advertised = firstRequest.tools.map((t: { function: { name: string } }) => t.function.name);
    expect(advertised.slice(0, 4)).toEqual([
      'canvas_add_object', 'builtin_web_search', 'builtin_web_fetch', 'builtin_geo_geocode',
    ]);
    expect(new Set(advertised).size).toBe(advertised.length);
    expect(firstRequest.messages[1].content).toContain('kind "llm" is a conventional language-model blueprint');
    expect(firstRequest.messages[1].content).toContain('kind "evermind" is BuilderForce\'s self-learning Evermind model');
    expect(firstRequest.messages[1].content).toContain('"create a workflow" means call canvas_add_object');
    expect(firstRequest.messages[1].content).toContain('do not call builtin_workflows_create or ask a follow-up question');
    expect(firstRequest.messages[1].content).toContain('call canvas_arrange_objects');
    expect(firstRequest.messages[1].content).toContain('Never emit tool_code');
    expect(firstRequest.messages[1].content).toContain('Never create a blank drawing or visual placeholder');
    expect(firstRequest.messages[1].content).toContain('A correction, complaint, question about a displayed value');
    expect(firstRequest.messages[1].content).toContain('Never create a replacement or duplicate');
    expect(firstRequest.messages[1].content).toContain('Never claim an object was updated unless canvas_update_object succeeded');
    expect(firstRequest.messages[1].content).toContain('add an Agent with that role\'s perspective');
    expect(firstRequest.messages[1].content).toContain('connect it to the Agent with canvas_connect_objects');
    expect(firstRequest.messages[1].content).toContain('never ask the user what "this" means');
    expect(firstRequest.messages[1].content).toContain('fields.pages containing real page objects');
    expect(firstRequest.messages[1].content).toContain('Never rely on default ecommerce copy');
  });

  /**
   * A PROMPT MAY ONLY NAME A TOOL THIS BOARD HAS.
   *
   * Both halves of this are a defect that shipped. The PRD paragraph lived in the
   * unconditional authoring block and instructed every anonymous board to "first call
   * canvas_read_project_prds" — account-required, and stripped before the request left
   * the browser. The SOCIAL block did the same for five social tools, and the model,
   * asked to connect the user's accounts, told them to go and use a social media
   * management platform instead (2026-08-15, ui 2026.8.17).
   *
   * The two are fixed in opposite directions on purpose: the PRD tools stay
   * account-required and their instructions moved behind the tenant branch; the social
   * tools became guest-gated and their instructions stayed, because connecting an
   * account is a real capability one free account away and a model that is not told
   * about it invents a worse limitation.
   *
   * `api/scripts/check-canvas-tool-contract.mjs` enforces this over the whole prompt;
   * this pins the two blocks the failures were actually in.
   */
  const promptOf = async (persistence: 'local' | 'server') => {
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'ok', toolCalls: [] });
    await runTurn({ prompt: 'connect all my socials', canvasSnapshot: '{"objects":[]}', persistence, canvasActions: [] });
    const request = mocks.streamChatCompletion.mock.calls.at(-1)![0];
    return request.messages.map((message: { content: string }) => message.content).join('\n');
  };

  it('never names an account-required tool to an anonymous board', async () => {
    const guest = await promptOf('local');
    expect(guest).not.toContain('canvas_read_project_prds');
    expect(guest).not.toContain('canvas_create_project_prd');
    expect(guest).not.toContain('canvas_add_inbox');
    // …and the anonymous block must not deny a capability the board now has.
    expect(guest).not.toContain('connected social accounts, canonical project PRDs');
  });

  it('keeps the PRD instructions for a board that has the PRD tools', async () => {
    const tenant = await promptOf('server');
    expect(tenant).toContain('first call canvas_read_project_prds');
    expect(tenant).toContain('Then call canvas_create_project_prd');
    expect(tenant).toContain('regardless of the current canvas selection');
  });

  it('tells BOTH surfaces how to connect a social account, and forbids the competitor answer', async () => {
    for (const persistence of ['local', 'server'] as const) {
      const prompt = await promptOf(persistence);
      expect(prompt).toContain('canvas_connect_social_account');
      expect(prompt).toContain('never tell the user to use a third-party social media management tool');
      // The one genuine limitation, kept distinct from the supported half.
      expect(prompt).toContain('BRAND-NEW account on a social network is the one thing you cannot do');
    }
  });

  /**
   * PRD 30 C0. "I want to run a marketing campaign" was answered with a portfolio
   * table (catalog `marketing.campaigns.list`) or a bare refusal. The journey is
   * unconditional and names only guest-safe `canvas_add_object`; inbox connect is
   * account-required and stays on the tenant branch.
   */
  it('walks a marketing campaign as a run on BOTH surfaces, never as a portfolio table', async () => {
    for (const persistence of ['local', 'server'] as const) {
      const prompt = await promptOf(persistence);
      expect(prompt).toContain('A request to run, launch, start or send a marketing campaign is a RUN, not a portfolio table');
      expect(prompt).toContain('Never tell the user to use a competing marketing platform');
      expect(prompt).toContain('author the emailCampaign (and emailTemplate) with canvas_add_object');
    }
  });

  /** The Studio lens starts every guest on "build me an app"; the build vocabulary is guest-safe. */
  it('tells BOTH surfaces how to build software, and never to remake an app already on the board', async () => {
    for (const persistence of ['local', 'server'] as const) {
      const prompt = await promptOf(persistence);
      expect(prompt).toContain('BUILDING A REAL WEBSITE, WEB APP OR MOBILE APP');
      expect(prompt).toContain('call canvas_create_build');
      expect(prompt).toContain('never call canvas_create_build to remake an app that is already there');
      // A board holds several apps: a different platform is a second build, not a refusal.
      expect(prompt).toContain('Create another build only for a genuinely different app or platform');
    }
  });

  it('names canvas_add_inbox only on a tenant board', async () => {
    const tenant = await promptOf('server');
    expect(tenant).toContain('canvas_add_inbox');
    expect(tenant).toContain('Growth → Mailboxes');
    const guest = await promptOf('local');
    expect(guest).not.toContain('canvas_add_inbox');
  });

  it('recovers a prose-only selected Website refinement and executes the update', async () => {
    const update = vi.fn(() => ({ ok: true, proposed: true, objectId: 'site-1' }));
    const pages = [{ id: 'home', name: 'Home', path: '/', sections: [
      { id: 'hero', kind: 'hero', heading: 'Turn operational data into confident decisions', body: 'Acme Analytics gives operators clarity.', cta: 'Book a demo' },
      { id: 'features', kind: 'features', heading: 'Decide sooner', items: [{ title: 'Live signals', body: 'See risk early.' }] },
    ] }];
    mocks.streamChatCompletion
      .mockResolvedValueOnce({ text: 'I will update the website with that content.', toolCalls: [] })
      .mockResolvedValueOnce({ text: '', toolCalls: [{ id: 'update-site', name: 'canvas_update_object', args: JSON.stringify({ objectId: 'site-1', fields: { pages, websiteTheme: { style: 'technical', accent: '#28c9b7' } } }) }] })
      .mockResolvedValueOnce({ text: 'I updated the selected website with the Acme content and navigation.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'Use Home, About, Services, and Contact and change the headline for Acme Analytics.',
      canvasSnapshot: JSON.stringify({ scope: 'selection', selectedObjectIds: ['site-1'], objects: [{ id: 'site-1', kind: 'website', title: 'Acme', mutableFields: ['pages', 'websiteTheme'] }] }),
      persistence: 'local',
      canvasActions: [{ name: 'canvas_update_object', description: 'Update', parameters: { type: 'object' }, mutates: true, run: update }],
    });

    expect(update).toHaveBeenCalledWith({ objectId: 'site-1', fields: { pages, websiteTheme: { style: 'technical', accent: '#28c9b7' } } });
    expect(answer).toContain('updated the selected website');
    expect(mocks.streamChatCompletion.mock.calls[1][0].messages.some((message: { content: string }) => message.content.includes('prior response described or discussed'))).toBe(true);
  });

  it('captures resolved model provenance for every iteration, and retires nothing it cannot replace', async () => {
    const completions: unknown[] = [];
    const disabled = vi.fn();
    const stalled = { text: 'I will create it.', toolCalls: [], resolvedModel: 'weak/model', resolvedVendor: 'weak-provider', account: 'shared', finishReason: 'stop' };
    mocks.streamChatCompletion
      .mockResolvedValueOnce(stalled)
      .mockResolvedValueOnce({ ...stalled, text: 'Tell me what to create.' })
      // There is no proven model to hand the turn to, so the ladder spends its second
      // act-now escalation here rather than giving up three rungs early.
      .mockResolvedValueOnce({ ...stalled, text: 'Here is what the document would say.' });

    await runTurn({
      prompt: 'Create a document on the canvas', canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: vi.fn() }],
      onCompletion: (completion) => completions.push(completion),
      onModelDisabled: disabled,
    });

    expect(completions).toMatchObject([
      { iteration: 1, resolvedModel: 'weak/model', resolvedVendor: 'weak-provider', account: 'shared', toolCalls: [] },
      { iteration: 2, resolvedModel: 'weak/model', resolvedVendor: 'weak-provider', account: 'shared', toolCalls: [] },
      { iteration: 3, resolvedModel: 'weak/model', toolCalls: [] },
    ]);
    // Counted RELATIVE to the first iteration, never as a literal: the guest career pack
    // is server-owned and its size is not this test's business. What is: once the model
    // has ignored an act-now directive, the three research tools are WITHDRAWN, so it
    // cannot spend the authoring attempts on the tools it was already stalling on.
    const advertised = (completions as Array<{ toolsAdvertised: number }>).map((c) => c.toolsAdvertised);
    expect(advertised[1]).toBe(advertised[0] - 3);
    expect(advertised[2]).toBe(advertised[0] - 3);
    // `weak/model` refused twice, but it was the ONLY model this turn ever reached, so
    // retiring it would leave the session with nothing to route to — see the
    // "does not disable the only model available" case. Retirement requires a
    // replacement, which the tool-calling-fallback test covers.
    expect(disabled).not.toHaveBeenCalled();
  });

  it('does not invoke an explicitly selected model disabled by this session', async () => {
    await expect(runTurn({
      prompt: 'Create a document', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [],
      model: 'weak/model', disabledModels: ['weak/model'],
    })).rejects.toThrow("Model 'weak/model' is disabled for this session");
    expect(mocks.streamChatCompletion).not.toHaveBeenCalled();
  });

  /**
   * The session-bricking regression. Auto-routing used to REFUSE to run once it had
   * landed on a model that would not execute a command, advising the user to "select a
   * different model" — advice a free-plan visitor cannot act on, and which the guest
   * gateway makes impossible anyway (it deletes any pin). Every later turn then died in
   * ~30ms without reaching a model (measured 2026-08-12, ui 2026.7.212).
   */
  it('routes AROUND a previously-failed model instead of refusing to run', async () => {
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'Here is the plan.', toolCalls: [], resolvedModel: 'other/model', finishReason: 'stop' });

    const answer = await runTurn({
      prompt: 'What should I know about SEO?', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [],
      disabledModels: ['weak/model'],
    });

    expect(answer).toBe('Here is the plan.');
    expect(mocks.streamChatCompletion.mock.calls[0][0].excludeModels).toEqual(['weak/model']);
  });

  it('still refuses an EXPLICIT pin the user can change themselves', async () => {
    await expect(runTurn({
      prompt: 'Create a document', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [],
      model: 'weak/model', modelStrict: true, disabledModels: ['weak/model'],
    })).rejects.toThrow("Model 'weak/model' is disabled for this session");
    expect(mocks.streamChatCompletion).not.toHaveBeenCalled();
  });

  it('does not disable the only model available — that ends the session, it does not protect it', async () => {
    const disabled = vi.fn();
    mocks.streamChatCompletion.mockResolvedValue({ text: 'I will create it.', toolCalls: [], resolvedModel: 'only/model', finishReason: 'stop' });

    await runTurn({
      prompt: 'Create a campaign plan on the canvas', canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: vi.fn() }],
      onModelDisabled: disabled,
    });

    // No proven alternative existed, so nothing is recorded against the model and the
    // NEXT turn still has a route.
    expect(disabled).not.toHaveBeenCalled();
  });

  it('surfaces a chat-only pinned model refusing tools as the typed verdict, without retrying or disabling it', async () => {
    const disabled = vi.fn();
    const refusal = brainRequestError(400, { error: { code: TOOLS_UNSUPPORTED, message: TOOLS_UNSUPPORTED } });
    mocks.streamChatCompletion.mockRejectedValueOnce(refusal);

    const failure = await runTurn({
      prompt: 'Update to be an application that can create LLMs', canvasSnapshot: '{"objects":[]}', persistence: 'local',
      model: 'local/webllm/Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: vi.fn() }],
      onModelDisabled: disabled,
    }).then(() => null, (err: unknown) => err);

    expect(failure).not.toBeNull();
    expect(modelRefusalAction(failure)).toEqual({ kind: 'model_lacks_tools' });
    expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(1);
    expect(disabled).not.toHaveBeenCalled();
  });

  it('hands a stalled Canvas command back to a model that already demonstrated tool calling', async () => {
    const add = vi.fn(() => ({ ok: true, proposed: true }));
    const search = vi.fn(() => ({ ok: true, results: [] }));
    const disabled = vi.fn();
    const fallback = vi.fn();
    mocks.streamChatCompletion
      .mockResolvedValueOnce({ text: '', resolvedModel: 'minimaxai/minimax-m3', toolCalls: [{ id: 's1', name: 'builtin_web_search', args: '{"query":"site"}' }], finishReason: 'tool_calls' })
      .mockResolvedValueOnce({ text: '', resolvedModel: 'minimaxai/minimax-m3', toolCalls: [{ id: 's2', name: 'builtin_web_search', args: '{"query":"seo"}' }], finishReason: 'tool_calls' })
      .mockResolvedValueOnce({ text: 'I will create the guide.', resolvedModel: 'googleai/gemini-2.5-flash', toolCalls: [], finishReason: 'stop' })
      .mockResolvedValueOnce({ text: 'I still need to create it.', resolvedModel: 'googleai/gemini-2.5-flash', toolCalls: [], finishReason: 'stop' })
      .mockResolvedValueOnce({ text: '', resolvedModel: 'minimaxai/minimax-m3', toolCalls: [{ id: 'a1', name: 'canvas_add_object', args: '{"kind":"document","title":"SEO guide","fields":{"content":"Improve titles and visual hierarchy."}}' }], finishReason: 'tool_calls' })
      .mockResolvedValueOnce({ text: 'I created the SEO and visual-improvement guide.', resolvedModel: 'minimaxai/minimax-m3', toolCalls: [], finishReason: 'stop' });

    const answer = await runTurn({
      prompt: 'Improve my website and provide an SEO and visual appeal guide.',
      canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [
        { name: 'builtin_web_search', description: 'Search', parameters: { type: 'object' }, mutates: false, run: search },
        { name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: add },
      ],
      onModelDisabled: disabled,
      onModelFallback: fallback,
    });

    expect(disabled).toHaveBeenCalledWith('googleai/gemini-2.5-flash');
    expect(fallback).toHaveBeenCalledWith('minimaxai/minimax-m3');
    expect(mocks.streamChatCompletion.mock.calls[1][0]).toMatchObject({ model: 'minimaxai/minimax-m3', modelStrict: false });
    expect(mocks.streamChatCompletion.mock.calls[4][0]).toMatchObject({ model: 'minimaxai/minimax-m3', modelStrict: true });
    expect(add).toHaveBeenCalledOnce();
    expect(answer).toContain('created the SEO');
  });

  /**
   * The measured public-canvas failure, 2026-08-12 (ui 2026.7.210): the transcript's
   * last assistant line was a failure notice, and the free model returned it back
   * verbatim with a "Brain: " prefix — 15 completion tokens, zero tool calls — which
   * the surface presented as a fresh answer and stored, compounding the prefix on the
   * turn after it.
   */
  it('retries instead of accepting a reply that just repeats the previous assistant message', async () => {
    const add = vi.fn(() => ({ ok: true, proposed: true }));
    const conversation = [
      { role: 'user' as const, content: 'i want to connect my email and run a marketing campaign' },
      { role: 'assistant' as const, content: "I couldn't prepare any canvas changes from that request." },
    ];
    mocks.streamChatCompletion
      .mockResolvedValueOnce({ text: "Brain: I couldn't prepare any canvas changes from that request.", toolCalls: [], resolvedModel: 'minimaxai/minimax-m3', finishReason: 'stop' })
      .mockResolvedValueOnce({ text: '', toolCalls: [{ id: 'a1', name: 'canvas_add_object', args: '{"kind":"emailCampaign","title":"Launch campaign"}' }], resolvedModel: 'minimaxai/minimax-m3', finishReason: 'tool_calls' })
      .mockResolvedValueOnce({ text: 'I drafted the campaign on the canvas.', toolCalls: [], resolvedModel: 'minimaxai/minimax-m3', finishReason: 'stop' });

    const answer = await runTurn({
      prompt: 'I want to connect my email and run a marketing campaign',
      canvasSnapshot: '{"objects":[]}', persistence: 'local', conversation,
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: add }],
    });

    expect(add).toHaveBeenCalledOnce();
    expect(answer).toBe('I drafted the campaign on the canvas.');
    expect(mocks.streamChatCompletion.mock.calls[1][0].messages.some(
      (message: { content: string }) => message.content.includes('repeated an earlier message'),
    )).toBe(true);
  });

  it('strips a speaker label the model copied onto its own answer', async () => {
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'Brain: Here is what SEO work matters most.', toolCalls: [], finishReason: 'stop' });

    await expect(runTurn({
      prompt: 'What should I know about SEO?',
      canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [],
    })).resolves.toBe('Here is what SEO work matters most.');
  });

  /**
   * The measured Creation Canvas failure, 2026-08-14 (ui 2026.8.15). "help me write an
   * email to my boss asking for a raise. Provide coaching on how to get a raise" — a
   * drafting request the canvas exists to serve — ran for 71 seconds, produced the email
   * and the coaching TWICE, and showed the user "I couldn't prepare any canvas changes
   * from that request." The model never called canvas_add_object, so both answers were
   * discarded and the only copy of the work went with them.
   *
   * Not creating the object is a shortfall. Destroying the answer is data loss, and it is
   * the half the user actually feels.
   */
  it('delivers the answer a stalled model DID give instead of destroying it for a dead-end notice', async () => {
    const unanswered = vi.fn();
    const add = vi.fn(() => ({ ok: true, proposed: true }));
    const draft = 'Subject: Reviewing my compensation\n\nHi Dana, I would like to discuss my salary at our next 1:1.';
    mocks.streamChatCompletion
      .mockResolvedValueOnce({ text: draft, toolCalls: [], resolvedModel: 'minimaxai/minimax-m3', finishReason: 'stop' })
      .mockResolvedValueOnce({ text: `${draft}\n\nAsk for a specific number backed by market data.`, toolCalls: [], resolvedModel: 'minimaxai/minimax-m3', finishReason: 'stop' })
      .mockResolvedValueOnce({ text: `${draft}\n\nOpen with the impact you delivered this year.`, toolCalls: [], resolvedModel: 'minimaxai/minimax-m3', finishReason: 'stop' });

    const answer = await runTurn({
      prompt: 'help me write an email to my boss asking for a raise. Provide coaching on how to get a raise',
      canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: add }],
      onUnanswered: unanswered,
    });

    expect(add).not.toHaveBeenCalled();
    expect(answer).toContain('Reviewing my compensation');
    expect(answer).toContain('impact you delivered this year');
    // Honest about the board, without throwing the work away to say so.
    expect(answer).toContain('did not put anything on the canvas');
    // It is a real answer, so it belongs in the transcript — a runtime notice does not.
    expect(unanswered).not.toHaveBeenCalled();
    // Three rungs were spent before giving up, not one.
    expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(3);
    const directives = mocks.streamChatCompletion.mock.calls[2][0].messages
      .filter((message: { role: string }) => message.role === 'system')
      .map((message: { content: string }) => message.content).join('\n');
    expect(directives).toContain('Prose in a reply is NOT a canvas artifact');
  });

  it('reports a runtime notice as UNANSWERED so the surface keeps it out of the transcript', async () => {
    const unanswered = vi.fn();
    mocks.streamChatCompletion.mockResolvedValue({ text: '', toolCalls: [], resolvedModel: 'weak/model', finishReason: 'stop' });

    const answer = await runTurn({
      prompt: 'Create a campaign plan on the canvas',
      canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: vi.fn() }],
      onUnanswered: unanswered,
    });

    expect(answer).toBe("I couldn't prepare any canvas changes from that request.");
    expect(unanswered).toHaveBeenCalledWith({ reason: 'command-not-executed' });
  });

  it('retries a turn TRUNCATED at the output ceiling with a smaller-output directive, not "you repeated yourself"', async () => {
    const run = vi.fn(() => ({ ok: true, proposed: true }));
    mocks.streamChatCompletion
      // The model was mid-way through authoring canvas_add_object when the ceiling
      // cut it off, so the call never reaches us — indistinguishable from silence
      // except for finishReason.
      .mockResolvedValueOnce({ text: 'Here is the launch plan for', toolCalls: [], resolvedModel: 'weak/model', finishReason: 'length' })
      .mockResolvedValueOnce({ text: '', toolCalls: [{ id: 'a1', name: 'canvas_add_object', args: '{"kind":"document","title":"Launch plan","fields":{"content":"Week 1: brief."}}' }], resolvedModel: 'weak/model', finishReason: 'tool_calls' })
      .mockResolvedValueOnce({ text: 'I added the launch plan.', toolCalls: [], resolvedModel: 'weak/model', finishReason: 'stop' });

    const answer = await runTurn({
      prompt: 'Create a launch plan on the canvas',
      canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run }],
    });

    expect(answer).toBe('I added the launch plan.');
    const directives = mocks.streamChatCompletion.mock.calls[1][0].messages
      .filter((message: { role: string }) => message.role === 'system')
      .map((message: { content: string }) => message.content).join('\n');
    expect(directives).toContain('cut off at the output limit');
    expect(directives).not.toContain('repeated an earlier message');
  });

  it('retries an unparseable tool call by re-encoding it rather than asking for an answer', async () => {
    const run = vi.fn(() => ({ ok: true, proposed: true }));
    mocks.streamChatCompletion
      .mockResolvedValueOnce({ text: '', toolCalls: [], resolvedModel: 'googleai/gemini-2.5-flash', finishReason: 'MALFORMED_FUNCTION_CALL' })
      .mockResolvedValueOnce({ text: '', toolCalls: [{ id: 'a1', name: 'canvas_add_object', args: '{"kind":"document","title":"Launch plan","fields":{"content":"Week 1: brief."}}' }], resolvedModel: 'googleai/gemini-2.5-flash', finishReason: 'tool_calls' })
      .mockResolvedValueOnce({ text: 'I added the launch plan.', toolCalls: [], resolvedModel: 'googleai/gemini-2.5-flash', finishReason: 'stop' });

    const trace = vi.fn();
    const answer = await runTurn({
      prompt: 'Create a launch plan on the canvas',
      canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run }],
      onTrace: trace,
    });

    expect(answer).toBe('I added the launch plan.');
    const directives = mocks.streamChatCompletion.mock.calls[1][0].messages
      .filter((message: { role: string }) => message.role === 'system')
      .map((message: { content: string }) => message.content).join('\n');
    expect(directives).toContain('could not be parsed');
    // The discarded attempt is recorded: a run that looks like "0 tool calls" in the
    // report was actually a model trying to act.
    expect(trace.mock.calls.some((call: unknown[]) => {
      const event = call[0] as { label?: string; category?: string; isError?: boolean; result?: { finishReason?: string; model?: string | null; attempt?: number } } | undefined;
      return event?.label === NOTICES.toolCallUnreadableRetry(1, MAX_INTERRUPTED_TURN_RECOVERIES)
        && event.category === 'message' && event.isError === false
        && event.result?.finishReason === 'MALFORMED_FUNCTION_CALL' && event.result.attempt === 1;
    })).toBe(true);
  });

  it('tells an anonymous canvas which capabilities need an account instead of leaving it to guess', async () => {
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'Signing up unlocks the mailbox; here is the plan meanwhile.', toolCalls: [], finishReason: 'stop' });

    await runTurn({
      prompt: 'I want to connect my email and run a marketing campaign',
      canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [],
    });

    const systemBlocks = mocks.streamChatCompletion.mock.calls[0][0].messages
      .filter((message: { role: string }) => message.role === 'system')
      .map((message: { content: string }) => message.content).join('\n');
    expect(systemBlocks).toContain('This is an ANONYMOUS canvas');
    expect(systemBlocks).toContain('Never answer a request like that with a refusal alone');
  });

  it('finishes the exact website-redesign request instead of exhausting the turn on encyclopedic search', async () => {
    const prompt = 'i have an existing website (https://burnrateos.com/) I want to improve it with a new website design. Research other websites that provide business tools and design a better UI/UX. Show me a comparisoin between the two designs. Provide step by step guidance to the new website.';
    const fetch = vi.fn(() => ({ ok: true, url: 'https://burnrateos.com/', title: 'BurnRateOS', text: 'AI C-Suite for founders' }));
    const search = vi.fn()
      .mockReturnValueOnce({ ok: true, results: [], coverage: 'encyclopedic', attribution: 'Wikipedia' })
      .mockReturnValueOnce({ ok: true, results: [{ title: 'Unrelated article', url: 'https://en.wikipedia.org/wiki/Example' }], coverage: 'encyclopedic', attribution: 'Wikipedia' });
    const addObject = vi.fn()
      .mockReturnValueOnce({ ok: true, proposed: true, object: { id: 'site-1', kind: 'website' } })
      .mockReturnValueOnce({ ok: true, proposed: true, object: { id: 'guide-1', kind: 'document' } });
    const searchCall = (id: number) => ({
      text: '', toolCalls: [{ id: `search-${id}`, name: 'builtin_web_search', args: JSON.stringify({ query: `SaaS design attempt ${id}` }) }],
    });
    mocks.streamChatCompletion
      .mockResolvedValueOnce({ text: '', toolCalls: [{ id: 'fetch-current', name: 'builtin_web_fetch', args: JSON.stringify({ url: 'https://burnrateos.com/' }) }] })
      .mockResolvedValueOnce(searchCall(1))
      .mockResolvedValueOnce(searchCall(2))
      .mockResolvedValueOnce(searchCall(3))
      .mockResolvedValueOnce(searchCall(4))
      .mockResolvedValueOnce(searchCall(5))
      .mockResolvedValueOnce({ text: 'Here is a general summary of SaaS design principles.', toolCalls: [] })
      .mockResolvedValueOnce({
        text: '',
        toolCalls: [
          { id: 'add-site', name: 'canvas_add_object', args: JSON.stringify({ kind: 'website', title: 'BurnRateOS redesign', fields: { pages: [{ id: 'home', name: 'Home', path: '/', sections: [{ id: 'hero', kind: 'hero', heading: 'Know your runway. Decide what comes next.', body: 'One operating view for founders.', cta: 'Start free' }, { id: 'proof', kind: 'features', heading: 'Operate with confidence', items: [{ title: 'Runway', body: 'See risk before it becomes urgent.' }] }] }], websiteTheme: { style: 'technical' } } }) },
          { id: 'add-guide', name: 'canvas_add_object', args: JSON.stringify({ kind: 'document', title: 'Current vs proposed design and implementation guide', fields: { content: 'Evidence, side-by-side comparison, priorities, and step-by-step implementation guidance.', sources: ['https://burnrateos.com/'] } }) },
        ],
      })
      .mockResolvedValueOnce({ text: 'The redesign and the implementation guide are on the board.', toolCalls: [] });

    const answer = await runTurn({
      prompt,
      canvasSnapshot: '{"objects":[{"kind":"chat","title":"Brain"}]}',
      persistence: 'server',
      canvasActions: [
        { name: 'builtin_web_fetch', description: 'Fetch', parameters: { type: 'object' }, mutates: false, run: fetch },
        { name: 'builtin_web_search', description: 'Search', parameters: { type: 'object' }, mutates: false, run: search },
        { name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: addObject },
      ],
    });

    expect(fetch).toHaveBeenCalledOnce();
    expect(search).toHaveBeenCalledTimes(2);
    expect(addObject).toHaveBeenCalledTimes(2);
    expect(addObject.mock.calls.map(([args]) => args.kind)).toEqual(['website', 'document']);
    expect(answer).toBe('The redesign and the implementation guide are on the board.');
    expect(mocks.streamChatCompletion.mock.calls[0][0].maxTokens).toBe(3_200);
    expect(mocks.streamChatCompletion.mock.calls[0][0].messages.some((message: { content: string }) => message.content.includes('A generic SaaS-principles summary is not completion'))).toBe(true);
    // Prose recovery arms authoring; there is no step-cap countdown to do it earlier.
    const authoringRequest = mocks.streamChatCompletion.mock.calls[7][0];
    expect(authoringRequest.tools.map((tool: { function: { name: string } }) => tool.function.name)).toEqual(['canvas_add_object']);
    expect(authoringRequest.messages.some((message: { content: string }) => message.content.includes('research phase is over'))).toBe(true);
  });

  it('recovers an actionless C-suite teammate response and executes the canvas request', async () => {
    const addObject = vi.fn()
      .mockReturnValueOnce({ ok: true, proposed: true, object: { id: 'cto-1', kind: 'agent', title: 'CTO' } })
      .mockReturnValueOnce({ ok: true, proposed: true, object: { id: 'review-1', kind: 'document', title: 'Production readiness review' } });
    const connectObjects = vi.fn(() => ({ ok: true, proposed: true, connectionId: 'edge-1' }));
    mocks.streamChatCompletion
      .mockResolvedValueOnce({
        text: 'What specific project or feature should the CTO review?',
        toolCalls: [],
      })
      .mockResolvedValueOnce({
        text: '',
        toolCalls: [
          { id: 'add-cto', name: 'canvas_add_object', args: JSON.stringify({ kind: 'agent', title: 'CTO', fields: { instructions: 'Review production readiness.' } }) },
          { id: 'add-review', name: 'canvas_add_object', args: JSON.stringify({ kind: 'document', title: 'Production readiness review', fields: { content: 'Architecture, security, deployment, observability, rollback, and launch gates.' } }) },
          { id: 'connect', name: 'canvas_connect_objects', args: JSON.stringify({ sourceId: 'cto-1', targetId: 'review-1', label: 'reviews' }) },
        ],
      })
      .mockResolvedValueOnce({ text: 'I added the CTO and a connected production-readiness review.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'Bring the CTO in to review how this ships to production',
      canvasSnapshot: '{"objects":[{"kind":"chat","title":"Brain"}]}',
      persistence: 'local',
      canvasActions: [
        { name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: addObject },
        { name: 'canvas_connect_objects', description: 'Connect', parameters: { type: 'object' }, mutates: true, run: connectObjects },
      ],
    });

    expect(answer).toBe('I added the CTO and a connected production-readiness review.');
    expect(addObject).toHaveBeenCalledTimes(2);
    expect(connectObjects).toHaveBeenCalledWith({ sourceId: 'cto-1', targetId: 'review-1', label: 'reviews' });
    const recoveryMessages = mocks.streamChatCompletion.mock.calls[1][0].messages;
    expect(recoveryMessages.some((message: { content: string }) => message.content.includes('prior response did not execute'))).toBe(true);
  });

  it('does not force a canvas mutation for an informational executive-role question', async () => {
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'A CTO leads the technology strategy.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'What does a CTO do?', canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: vi.fn() }],
    });

    expect(answer).toBe('A CTO leads the technology strategy.');
    expect(mocks.streamChatCompletion).toHaveBeenCalledOnce();
  });

  it('does not rewrite an informational answer merely because it names an artifact', async () => {
    const answerText = 'CommonMark is a standardized document format; Atom or RSS exposes blog updates across platforms.';
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: answerText, toolCalls: [] });

    const answer = await runTurn({
      prompt: 'What is a standard cross-platform headless blog format?',
      canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: vi.fn() }],
    });

    expect(answer).toBe(answerText);
    expect(mocks.streamChatCompletion).toHaveBeenCalledOnce();
  });

  it('runs an invited Canvas agent under its own identity and instructions', async () => {
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'I recommend validating demand before expanding scope.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'Contribute to the launch discussion', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [],
      participant: { ref: 'market-researcher', name: 'Market Researcher', instructions: 'Challenge unsupported market assumptions.' },
      conversation: [{ role: 'user', content: 'Should we launch this product?' }],
    });

    expect(answer).toContain('validating demand');
    const system = mocks.streamChatCompletion.mock.calls[0][0].messages[1].content;
    expect(system).toContain('You are Market Researcher, an invited specialist agent');
    expect(system).toContain('Challenge unsupported market assumptions.');
    expect(system).toContain('Do not pretend to be Brain');
  });

  it('does not claim that a large document stub satisfies the requested page count', async () => {
    const run = vi.fn(() => ({ ok: true, proposed: true }));
    mocks.streamChatCompletion
      .mockResolvedValueOnce({
        text: '',
        toolCalls: [{ id: 'call-document', name: 'canvas_add_object', args: JSON.stringify({
          kind: 'document', title: 'Comprehensive Astronomy',
          fields: { content: 'A short astronomy overview that describes the intended scope.' },
        }) }],
      })
      .mockResolvedValueOnce({ text: 'I created the complete 400-page Word document.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'create a 400 page word doc on astronomy', canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run }],
    });

    expect(run).toHaveBeenCalledOnce();
    expect(answer).toContain('not the requested 400 pages');
    expect(answer).toContain('I have not marked it complete');
    expect(answer).not.toContain('complete 400-page');
  });

  it('preserves the model answer when the document meets a small requested length', async () => {
    const run = vi.fn(() => ({ ok: true, proposed: true }));
    mocks.streamChatCompletion
      .mockResolvedValueOnce({
        text: '',
        toolCalls: [{ id: 'call-document', name: 'canvas_add_object', args: JSON.stringify({
          kind: 'document', fields: { markdown: Array.from({ length: 310 }, (_, index) => `word${index}`).join(' ') },
        }) }],
      })
      .mockResolvedValueOnce({ text: 'I created the requested one-page document.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'write a 1 page document', canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run }],
    });

    expect(answer).toBe('I created the requested one-page document.');
  });

  it('corrects a false completion claim on a follow-up status question', async () => {
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'Yes, I am creating it now. I added the 400-page document.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'are you creating the document?',
      canvasSnapshot: JSON.stringify({ objects: [{ kind: 'document', title: 'Astronomy', content: 'Only a short scope description.' }] }),
      persistence: 'local', canvasActions: [],
      conversation: [
        { role: 'user', content: 'create a 400 page word doc on astronomy' },
        { role: 'assistant', content: 'I will create it.' },
      ],
    });

    expect(answer).toContain('does not verify the requested 400 pages');
    expect(answer).toContain('it is not complete');
    expect(answer).not.toContain('400-page document');
  });

  it('does not stop a successful canvas turn at the old eight-step cap', async () => {
    const run = vi.fn(() => ({ ok: true, proposed: true }));
    let step = 0;
    mocks.streamChatCompletion.mockImplementation(async () => {
      step += 1;
      if (step <= 9) {
        return { text: '', toolCalls: [{ id: `call-${step}`, name: 'canvas_add_object', args: JSON.stringify({ kind: 'note' }) }] };
      }
      return { text: 'Nine notes are on the board.', toolCalls: [] };
    });

    const answer = await runTurn({
      prompt: 'add notes', canvasSnapshot: '{"objects":[]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run }],
    });

    expect(run).toHaveBeenCalledTimes(9);
    expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(10);
    expect(answer).toBe('Nine notes are on the board.');
    expect(answer).not.toBe(NOTICES.stepsExhausted([]));
  });

  it('reports a rejected layout operation instead of claiming that changes exist', async () => {
    const run = vi.fn(() => ({ error: 'At least two unlocked objects are required to arrange the canvas' }));
    mocks.streamChatCompletion.mockResolvedValue({
      text: '',
      toolCalls: [{ id: 'call-layout', name: 'canvas_arrange_objects', args: '{}' }],
    });

    const answer = await runTurn({
      prompt: 'fix the layout', canvasSnapshot: '{"scope":"selection","objects":[{"id":"brain"}]}', persistence: 'local',
      canvasActions: [{ name: 'canvas_arrange_objects', description: 'Arrange', parameters: { type: 'object' }, mutates: true, run }],
    });

    expect(answer).toBe("I couldn't prepare the requested canvas changes: At least two unlocked objects are required to arrange the canvas");
  });

  it('uses canonical Brain auto-approve for mutating tenant actions', async () => {
    const run = vi.fn(() => ({ ok: true }));
    const confirmAction = vi.fn(async () => false);
    mocks.streamChatCompletion
      .mockResolvedValueOnce({ text: '', toolCalls: [{ id: 'call-tenant', name: 'tenant_update', args: '{"enabled":true}' }] })
      .mockResolvedValueOnce({ text: 'Updated.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'update it', canvasSnapshot: '{"objects":[]}', persistence: 'local', autoApprove: true,
      confirmAction,
      canvasActions: [{ name: 'tenant_update', description: 'Update tenant state', parameters: { type: 'object' }, mutates: true, run }],
    });

    expect(run).toHaveBeenCalledWith({ enabled: true });
    expect(confirmAction).not.toHaveBeenCalled();
    expect(answer).toBe('Updated.');
  });

  it('uses the in-app approval callback and never a browser prompt', async () => {
    const run = vi.fn(() => ({ ok: true }));
    const confirmAction = vi.fn(async () => true);
    mocks.streamChatCompletion
      .mockResolvedValueOnce({ text: '', toolCalls: [{ id: 'call-approved', name: 'tenant_update', args: '{"enabled":true}' }] })
      .mockResolvedValueOnce({ text: 'Approved and updated.', toolCalls: [] });

    await runTurn({
      prompt: 'update it', canvasSnapshot: '{"objects":[]}', persistence: 'local', confirmAction,
      canvasActions: [{ name: 'tenant_update', description: 'Update tenant state', parameters: { type: 'object' }, mutates: true, run }],
    });

    expect(confirmAction).toHaveBeenCalledWith({ name: 'tenant_update', args: { enabled: true } });
    expect(run).toHaveBeenCalledOnce();
  });

  it('grounds a project canvas turn with Evermind and reports recall and learning steps', async () => {
    const answer = 'Use the established launch checklist and preserve the approved review gate for every release.';
    const learn = vi.fn(async () => ({ ok: true, queued: 1 }));
    const onTrace = vi.fn();
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: answer, toolCalls: [] });

    await runTurn({
      prompt: 'How should we release?', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [],
      evermind: {
        recall: async () => ({ seeded: true, version: 4, mode: 'connected', items: [{ id: 8, text: 'Use the established launch checklist and preserve the approved review gate', score: .92 }] }),
        learn,
      },
      onTrace,
    });

    expect(mocks.streamChatCompletion.mock.calls[0][0].messages[1].content).toContain('[Evermind Memory');
    expect(learn).toHaveBeenCalledWith(answer, 'How should we release?');
    expect(onTrace.mock.calls.map(([event]) => event.category)).toEqual(['recall', 'learn', 'reconcile']);
  });
  const DATASET_SNAPSHOT = JSON.stringify({
    objects: [{ id: 'ds-1', kind: 'dataset', title: '07_30_2026.csv', rowCount: 812, columns: ['Shipment ID', 'Count Delivery'] }],
  });

  it('directs data questions to the query tool instead of authored values', async () => {
    mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'Done.', toolCalls: [] });

    await runTurn({
      prompt: 'chart the delivery success rate', canvasSnapshot: DATASET_SNAPSHOT, persistence: 'local', canvasActions: [],
    });

    const system = mocks.streamChatCompletion.mock.calls[0][0].messages[1].content;
    expect(system).toContain('must come from canvas_query_dataset');
    expect(system).toContain('placeholder or example figures');
    expect(system).toContain('materializeAs');
  });

  it('refuses to report a canvas artifact that no tool actually created', async () => {
    mocks.streamChatCompletion.mockResolvedValueOnce({
      text: 'I have created a table to visualize the shipment data, highlighting successes and failures.',
      toolCalls: [],
    });

    const answer = await runTurn({
      prompt: 'Use this data set to visualize as a table', canvasSnapshot: DATASET_SNAPSHOT, persistence: 'local', canvasActions: [],
    });

    expect(answer).toContain('did not actually make one');
    expect(answer).not.toContain('I have created a table');
  });

  it('keeps a creation claim when a canvas mutation really was proposed', async () => {
    mocks.streamChatCompletion
      .mockResolvedValueOnce({ text: '', toolCalls: [{ id: 'c1', name: 'canvas_query_dataset', args: JSON.stringify({ materializeAs: 'table' }) }] })
      .mockResolvedValueOnce({ text: 'I have created a table from all 812 rows.', toolCalls: [] });

    const answer = await runTurn({
      prompt: 'build the table', canvasSnapshot: DATASET_SNAPSHOT, persistence: 'local',
      canvasActions: [{
        name: 'canvas_query_dataset', description: 'Query', parameters: { type: 'object' }, mutates: true,
        run: () => ({ ok: true, proposed: true, groups: [{ key: 'Success', count: 700 }] }),
      }],
    });

    expect(answer).toBe('I have created a table from all 812 rows.');
  });

  it('flags fabricated figures when the canvas holds real rows', async () => {
    mocks.streamChatCompletion.mockResolvedValueOnce({
      text: "I've used placeholder values (75 successful, 25 unsuccessful) for demonstration purposes.",
      toolCalls: [{ id: 'c1', name: 'canvas_add_object', args: '{}' }],
    });
    mocks.streamChatCompletion.mockResolvedValueOnce({
      text: "I've used placeholder values (75 successful, 25 unsuccessful) for demonstration purposes.",
      toolCalls: [],
    });

    const answer = await runTurn({
      prompt: 'visualize it', canvasSnapshot: DATASET_SNAPSHOT, persistence: 'local',
      canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run: () => ({ ok: true, proposed: true }) }],
    });

    expect(answer).toContain('Those figures are not real');
  });
  // STOP. The composer's Stop button aborts the run: the signal reaches the model
  // stream, and the loop refuses to spend another round-trip or run another tool
  // after the user has said stop.
  /**
   * "create app" on a signed-in board (session bf886fc1, ui 2026.9.13): three
   * `canvas_write_build_file` calls ran with NO arguments and failed "A path is
   * required." — each the tail of a response that hit the 3,200-token ceiling, handed
   * to dispatch as `args: {}` — and a turn that had provisioned a workspace and written
   * five files ended "I couldn't prepare any canvas changes from that request".
   */
  describe('building an app', () => {
    const writeTool = (run: (args: unknown) => unknown) => ({
      name: 'canvas_write_build_file', description: 'Write a file', parameters: { type: 'object' }, mutates: true, run,
    });

    it('refuses a tool call the output limit cut off instead of running it with empty arguments, and tells the model to send less', async () => {
      const run = vi.fn(() => ({ ok: true, applied: true, path: 'src/a.js' }));
      mocks.streamChatCompletion
        .mockResolvedValueOnce({
          text: '', finishReason: 'length',
          toolCalls: [
            { id: 'c1', name: 'canvas_write_build_file', args: JSON.stringify({ path: 'src/a.js', content: 'export const a = 1;' }) },
            // The JSON never closed — this is what a truncated call looks like on the wire.
            { id: 'c2', name: 'canvas_write_build_file', args: '{"path":"src/b.js","content":"export const b' },
          ],
        })
        .mockResolvedValueOnce({ text: 'Both files are in place.', toolCalls: [], finishReason: 'stop' });
      const onTrace = vi.fn();

      const answer = await runTurn({ prompt: 'create app', canvasSnapshot: '{"objects":[]}', persistence: 'local', onTrace, canvasActions: [writeTool(run)] });

      expect(run).toHaveBeenCalledTimes(1);
      expect(run).toHaveBeenCalledWith({ path: 'src/a.js', content: 'export const a = 1;' });
      expect(answer).toBe('Both files are in place.');
      const transcript = mocks.streamChatCompletion.mock.calls[1][0].messages as Array<{ role: string; content: string }>;
      const toolRows = transcript.filter((row) => row.role === 'tool');
      expect(toolRows).toHaveLength(2);
      expect(toolRows[1].content).toContain('cut off by the output limit');
      expect(toolRows[1].content).toContain('NOT executed');
      // Once per round, after the complete calls ran: the narrower remedy, not "answer again".
      expect(transcript.at(-1)).toMatchObject({ role: 'system' });
      expect(transcript.at(-1)!.content).toContain('ONE file or ONE object per response');
      expect(onTrace).toHaveBeenCalledWith(expect.objectContaining({ category: 'error', label: 'canvas_write_build_file (cut off by the output limit)' }));
    });

    it('names unparseable arguments as the reason when the response was not cut off', async () => {
      const run = vi.fn(() => ({ ok: true, applied: true }));
      mocks.streamChatCompletion
        .mockResolvedValueOnce({ text: '', finishReason: 'tool_calls', toolCalls: [{ id: 'c1', name: 'canvas_write_build_file', args: '{path: src/a.js}' }] })
        .mockResolvedValueOnce({ text: 'Retried.', toolCalls: [], finishReason: 'stop' });

      await runTurn({ prompt: 'create app', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [writeTool(run)] });

      expect(run).not.toHaveBeenCalled();
      const transcript = mocks.streamChatCompletion.mock.calls[1][0].messages as Array<{ role: string; content: string }>;
      expect(transcript.find((row) => row.role === 'tool')!.content).toContain('not valid JSON');
    });

    it('widens the output ceiling after one object was cut off, so the re-send can fit', async () => {
      // Session bf886fc1: one consolidated document re-sent five times at 3,200 tokens,
      // cut off at the same place every time.
      const run = vi.fn(() => ({ ok: true, applied: true }));
      mocks.streamChatCompletion
        .mockResolvedValueOnce({ text: '', finishReason: 'length', toolCalls: [{ id: 'c1', name: 'canvas_add_object', args: '{"kind": "document", "title": "Competitive Analysis"' }] })
        .mockResolvedValueOnce({ text: 'Done.', toolCalls: [], finishReason: 'stop' });

      await runTurn({
        prompt: 'combine the competitor research into one document', canvasSnapshot: '{"objects":[]}', persistence: 'local',
        canvasActions: [{ name: 'canvas_add_object', description: 'Add an object', parameters: { type: 'object' }, mutates: true, run }],
      });

      expect(run).not.toHaveBeenCalled();
      expect(mocks.streamChatCompletion.mock.calls[0][0].maxTokens).toBe(3_200);
      expect(mocks.streamChatCompletion.mock.calls[1][0].maxTokens).toBe(CANVAS_BUILD_RESPONSE_TOKENS);
      const transcript = mocks.streamChatCompletion.mock.calls[1][0].messages as Array<{ role: string; content: string }>;
      expect(transcript.find((row) => row.role === 'tool')!.content).toContain('canvas_update_object');
    });

    it('counts a committed workspace write as canvas work and widens the output ceiling for the rest of the turn', async () => {
      const run = vi.fn(() => ({ ok: true, applied: true }));
      mocks.streamChatCompletion
        .mockResolvedValueOnce({ text: '', finishReason: 'tool_calls', toolCalls: [{ id: 'c1', name: 'canvas_create_build', args: JSON.stringify({ title: 'NutriPlan', modality: 'designer' }) }] })
        .mockResolvedValueOnce({ text: '', toolCalls: [], finishReason: 'stop' })
        .mockResolvedValueOnce({ text: '', toolCalls: [], finishReason: 'stop' });
      const onUnanswered = vi.fn();

      const answer = await runTurn({
        prompt: 'create app', canvasSnapshot: '{"objects":[]}', persistence: 'local', onUnanswered,
        canvasActions: [{ name: 'canvas_create_build', description: 'Create a build', parameters: { type: 'object' }, mutates: true, run }],
      });

      expect(mocks.streamChatCompletion.mock.calls[0][0].maxTokens).toBe(3_200);
      expect(mocks.streamChatCompletion.mock.calls[1][0].maxTokens).toBe(CANVAS_BUILD_RESPONSE_TOKENS);
      // A build IS a canvas change: never "I couldn't prepare any canvas changes" — but a
      // provisioned template is not the app either, so not "added to the canvas".
      expect(answer).toBe(NOTICES.buildNotAuthored);
      expect(onUnanswered).not.toHaveBeenCalled();
    });

    /**
     * Session `local-148925cf` (ui 2026.10.27): the model called canvas_create_build, then
     * ended with "I've created a new web project… you can now start adding files" above a
     * "Hello World!" preview. Provisioning made `canvasChanged` true, so no ladder fired.
     */
    it('does not let a build turn end after only provisioning the workspace — it is sent back to write the app', async () => {
      const create = vi.fn(() => ({ ok: true, applied: true }));
      const write = vi.fn(() => ({ ok: true, applied: true, path: 'src/main.jsx' }));
      mocks.streamChatCompletion
        .mockResolvedValueOnce({ text: '', finishReason: 'tool_calls', toolCalls: [{ id: 'c1', name: 'canvas_create_build', args: JSON.stringify({ title: 'Plans', modality: 'designer' }) }] })
        .mockResolvedValueOnce({ text: "I've created a new web project. You can now start adding files.", toolCalls: [], finishReason: 'stop' })
        .mockResolvedValueOnce({ text: '', finishReason: 'tool_calls', toolCalls: [{ id: 'c2', name: 'canvas_write_build_file', args: JSON.stringify({ path: 'src/main.jsx', content: 'app' }) }] })
        .mockResolvedValueOnce({ text: 'Your phone-plan site is live in the preview.', toolCalls: [], finishReason: 'stop' });

      const answer = await runTurn({
        prompt: 'Build a social media website that offers phone plans', canvasSnapshot: '{"objects":[]}', persistence: 'local',
        canvasActions: [
          { name: 'canvas_create_build', description: 'Create a build', parameters: { type: 'object' }, mutates: true, run: create },
          { name: 'canvas_write_build_file', description: 'Write a file', parameters: { type: 'object' }, mutates: true, run: write },
        ],
      });

      const third = mocks.streamChatCompletion.mock.calls[2][0].messages as Array<{ role: string; content: string }>;
      expect(third.some((row) => row.role === 'system' && row.content === BUILD_NOT_AUTHORED_DIRECTIVE)).toBe(true);
      expect(write).toHaveBeenCalledTimes(1);
      expect(answer).toBe('Your phone-plan site is live in the preview.');
    });

    it('reports a build that was provisioned but never written once every rung is spent, instead of the model claim', async () => {
      const create = vi.fn(() => ({ ok: true, applied: true }));
      mocks.streamChatCompletion
        .mockResolvedValueOnce({ text: '', finishReason: 'tool_calls', toolCalls: [{ id: 'c1', name: 'canvas_create_build', args: JSON.stringify({ title: 'Plans', modality: 'designer' }) }] })
        .mockResolvedValueOnce({ text: 'Project created — start adding files.', toolCalls: [], finishReason: 'stop' })
        .mockResolvedValueOnce({ text: 'The project is ready for you to edit.', toolCalls: [], finishReason: 'stop' })
        .mockResolvedValueOnce({ text: 'It is set up; go ahead and add your files.', toolCalls: [], finishReason: 'stop' });

      const answer = await runTurn({
        prompt: 'Build a social media website that offers phone plans', canvasSnapshot: '{"objects":[]}', persistence: 'local',
        canvasActions: [{ name: 'canvas_create_build', description: 'Create a build', parameters: { type: 'object' }, mutates: true, run: create }],
      });

      expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(4);
      expect(answer).toBe(NOTICES.buildNotAuthored);
    });

    it('does not stop a build turn at the old sixteen-step cap', async () => {
      const run = vi.fn(() => ({ ok: true, applied: true, path: 'src/x.js' }));
      let step = 0;
      mocks.streamChatCompletion.mockImplementation(async () => {
        step += 1;
        if (step <= 17) {
          return {
            text: '', finishReason: 'tool_calls',
            toolCalls: [{ id: `c${step}`, name: 'canvas_write_build_file', args: JSON.stringify({ path: 'src/x.js', content: `// ${step}` }) }],
          };
        }
        return { text: 'The app is written.', toolCalls: [], finishReason: 'stop' };
      });

      const answer = await runTurn({ prompt: 'create app', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [writeTool(run)] });

      expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(18);
      expect(run).toHaveBeenCalledTimes(17);
      expect(answer).toBe('The app is written.');
      expect(answer).not.toBe(NOTICES.stepsExhausted(['src/x.js']));
    });

    it('stops a turn whose app reads keep failing on the failure streak, not a step notice', async () => {
      // Session local-148925cf: "continue" re-read the app and never reached an edit.
      // A step cap used to cut that off. The stop is now the kernel's failure streak,
      // and the notice is the tool error — not "I used every step".
      const read = vi.fn(() => ({ error: 'missing' }));
      mocks.streamChatCompletion.mockImplementation(async () => ({
        text: '', finishReason: 'tool_calls',
        toolCalls: [{ id: 'r', name: 'canvas_read_build_file', args: JSON.stringify({ path: 'src/App.jsx' }) }],
      }));

      const answer = await runTurn({
        prompt: 'continue', canvasSnapshot: '{"objects":[]}', persistence: 'local',
        canvasActions: [{ name: 'canvas_read_build_file', description: 'Read a file', parameters: { type: 'object' }, mutates: false, run: read }],
      });

      expect(read).toHaveBeenCalledTimes(DEFAULT_TOOL_FAILURE_STREAK);
      expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(DEFAULT_TOOL_FAILURE_STREAK);
      expect(answer).toBe(NOTICES.toolError('missing'));
      expect(answer).not.toBe(NOTICES.stepsExhaustedUnchanged);
    });

    /**
     * The same session advertised 541 tools on every completion (~120K tokens of
     * schema), which no free coder's window holds — so a FREE-plan turn skipped its
     * whole pool and ran 16 of 16 completions on the funded `claude-sonnet-5` floor.
     */
    it('advertises at most CANVAS_TOOL_LIMIT tools per completion, always including the ones the prompt names', async () => {
      mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'ok', toolCalls: [], finishReason: 'stop' });
      const filler = Array.from({ length: 150 }, (_, index) => ({
        name: `canvas_filler_tool_${index}`, description: 'Unrelated to anything the user said', parameters: { type: 'object' }, mutates: false, run: () => ({ ok: true }),
      }));
      const named = ['canvas_add_object', 'canvas_read_object', 'canvas_read_snapshot'].map((name) => ({
        name, description: 'Named by the system prompt', parameters: { type: 'object' }, mutates: name === 'canvas_add_object', run: () => ({ ok: true }),
      }));
      const onCompletion = vi.fn();

      await runTurn({ prompt: 'hello', canvasSnapshot: '{"objects":[]}', persistence: 'local', onCompletion, canvasActions: [...filler, ...named] });

      const advertised = (mocks.streamChatCompletion.mock.calls[0][0].tools as Array<{ function: { name: string } }>).map((tool) => tool.function.name);
      expect(advertised.length).toBeLessThanOrEqual(CANVAS_TOOL_LIMIT);
      expect(advertised.length).toBeLessThan(150);
      for (const tool of named) expect(advertised).toContain(tool.name);
      expect(onCompletion).toHaveBeenCalledWith(expect.objectContaining({ toolsAdvertised: advertised.length }));
    });
  });

  describe('when the user stops the run', () => {
    // The stream receives the turn's OWN signal, not the caller's, because the stall
    // watchdog has to be able to abandon a silent provider without the user pressing
    // anything. What must survive that indirection is Stop itself: aborting the
    // caller's signal has to abort the request that is actually in flight.
    it('aborts the in-flight model stream when the caller stops the run', async () => {
      const controller = new AbortController();
      let streamSignal: AbortSignal | undefined;
      let inFlight: () => void = () => {};
      const requestSent = new Promise<void>((resolve) => { inFlight = resolve; });
      mocks.streamChatCompletion.mockImplementationOnce((request: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
        streamSignal = request.signal;
        request.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        inFlight();
      }));

      const turn = runTurn({
        prompt: 'draft it', canvasSnapshot: '{"objects":[]}', persistence: 'local',
        canvasActions: [], signal: controller.signal,
      });
      await requestSent;
      expect(streamSignal?.aborted).toBe(false);

      controller.abort();
      await expect(turn).rejects.toSatisfy(isCanvasRunAborted);
      expect(streamSignal?.aborted).toBe(true);
    });

    it('refuses to start a turn that was already stopped', async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(runTurn({
        prompt: 'draft it', canvasSnapshot: '{"objects":[]}', persistence: 'local',
        canvasActions: [], signal: controller.signal,
      })).rejects.toBeInstanceOf(CanvasRunAbortedError);
      expect(mocks.streamChatCompletion).not.toHaveBeenCalled();
    });

    it('runs no further tool and no further round-trip once stopped mid-stream', async () => {
      const controller = new AbortController();
      const run = vi.fn(() => ({ ok: true, proposed: true }));
      // The model answers with two tool calls and the user stops while it streams.
      mocks.streamChatCompletion.mockImplementationOnce(async () => {
        controller.abort();
        return { text: '', toolCalls: [
          { id: 'c1', name: 'canvas_add_object', args: '{}' },
          { id: 'c2', name: 'canvas_add_object', args: '{}' },
        ] };
      });

      const failure = await runTurn({
        prompt: 'build it', canvasSnapshot: '{"objects":[]}', persistence: 'local',
        canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run }],
        signal: controller.signal,
      }).catch((error: unknown) => error);

      expect(isCanvasRunAborted(failure)).toBe(true);
      expect(run).not.toHaveBeenCalled();
      expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(1);
    });

    it('recognises the transport-level AbortError as a stop, not a failure', () => {
      const aborted = new Error('The operation was aborted.');
      aborted.name = 'AbortError';
      expect(isCanvasRunAborted(aborted)).toBe(true);
      expect(isCanvasRunAborted(new Error('gateway exploded'))).toBe(false);
    });
  });

  /**
   * A PROVIDER THAT BREAKS MID-ANSWER.
   *
   * Measured 2026-10-17 (ui 2026.10.52): an auto-routed turn put its architecture diagram
   * on the board, then the next round-trip died on an in-band "Upstream error from
   * Nvidia: Service temporarily overloaded" — and that raw sentence was the whole reply.
   * The turn must route around the broken model and carry on.
   */
  describe('when the model provider fails mid-answer', () => {
    const overloaded = () => new StreamInterruptedError('the model failed mid-answer: Upstream error from Nvidia: Service temporarily overloaded', 'nvidia/nemotron');

    it('continues the turn on another model, excluding the one that broke', async () => {
      const run = vi.fn(() => ({ ok: true, proposed: true }));
      mocks.streamChatCompletion
        .mockResolvedValueOnce({ text: '', resolvedModel: 'nvidia/nemotron', finishReason: 'tool_calls', toolCalls: [{ id: 'c1', name: 'canvas_add_object', args: '{"kind":"diagram","title":"Architecture"}' }] })
        .mockRejectedValueOnce(overloaded())
        .mockResolvedValueOnce({ text: 'Here is the roadmap.', resolvedModel: 'other/model', finishReason: 'stop', toolCalls: [] });

      const answer = await runTurn({
        prompt: 'share a roadmap and architecture', canvasSnapshot: '{"objects":[]}', persistence: 'local',
        canvasActions: [{ name: 'canvas_add_object', description: 'Add', parameters: { type: 'object' }, mutates: true, run }],
      });

      expect(answer).toBe('Here is the roadmap.');
      expect(answer).not.toContain('Upstream error');
      expect(mocks.streamChatCompletion.mock.calls[2][0]).toMatchObject({ model: undefined, excludeModels: ['nvidia/nemotron'] });
    });

    it('ends on the localized provider notice — never the vendor error — when no model is left', async () => {
      mocks.streamChatCompletion.mockRejectedValue(overloaded());
      const onUnanswered = vi.fn();

      const answer = await runTurn({ prompt: 'draft it', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [], onUnanswered });

      expect(answer).toBe(NOTICES.providerFailed);
      expect(onUnanswered).toHaveBeenCalledWith({ reason: 'no-answer', detail: 'provider-failed' });
      // One failure, one re-route, one failure — then stop.
      expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(2);
    });
  });

  /**
   * A PROVIDER THAT GOES SILENT.
   *
   * Measured 2026-08-15: a completion took 134 seconds to return nothing, the loop asked
   * again, and the canvas sat on "Reading" for four minutes with no ceiling of any kind.
   * Silence is now bounded by THE stream client's idle rule at the canvas's budget, and a
   * silent stream arrives as the same interruption every other provider failure does —
   * routed around, then ended with a notice that does not blame the user's request.
   */
  describe('when the model provider stops responding', () => {
    /** What the stream client throws when its idle rule trips. */
    const silent = (model?: string) => new StreamInterruptedError('the stream went silent for 75s', model);

    it('bounds every round-trip with the canvas budget on the shared silence rule', async () => {
      mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'Hello.', toolCalls: [] });

      await runTurn({ prompt: 'draft it', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [] });

      expect(mocks.streamChatCompletion.mock.calls[0][0]).toMatchObject({ idleTimeoutMs: CANVAS_STREAM_IDLE_MS });
    });

    it('abandons a silent provider, says why, and keeps the notice out of the transcript', async () => {
      mocks.streamChatCompletion.mockRejectedValue(silent());
      const onUnanswered = vi.fn();

      const answer = await runTurn({ prompt: 'draft it', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [], onUnanswered });

      expect(answer).toBe(NOTICES.providerFailed);
      expect(answer).not.toBe(NOTICES.noAnswer);
      expect(onUnanswered).toHaveBeenCalledWith({ reason: 'no-answer', detail: 'provider-failed' });
    });

    /**
     * Measured 2026-10-10 (session `local-6d36899d`, ui 2026.10.31, "build a marketing site
     * for phones"): a free model wrote `index.html`, stalled, and the turn reported "I added
     * the requested content to the canvas" above a "Hello World!" preview. An auto-routed
     * turn must ask the gateway for another model, and an abandoned turn must never be
     * reported as delivered.
     */
    describe('part-way through a build', () => {
      const writeFile = { name: 'canvas_write_build_file', description: 'Write', parameters: { type: 'object' }, mutates: true, run: vi.fn(() => ({ ok: true, applied: true, path: 'index.html' })) };
      const wroteIndex = { text: '', resolvedModel: 'free/model', finishReason: 'tool_calls', toolCalls: [{ id: 'w1', name: 'canvas_write_build_file', args: '{"objectId":"b1","path":"index.html","content":"<!doctype html>"}' }] };

      it('re-routes an auto turn away from a model that went silent with nothing proven to switch to', async () => {
        mocks.streamChatCompletion
          .mockResolvedValueOnce(wroteIndex)
          .mockRejectedValueOnce(silent('free/model'))
          .mockResolvedValueOnce({ text: 'I built the marketing site.', resolvedModel: 'other/model', finishReason: 'stop', toolCalls: [] });

        const answer = await runTurn({ prompt: 'build a marketing site for phones', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [writeFile] });

        expect(answer).toBe('I built the marketing site.');
        expect(mocks.streamChatCompletion.mock.calls[2][0]).toMatchObject({ model: undefined, excludeModels: ['free/model'] });
      });

      it('says the work stopped part-way — never "added to the canvas" — when no model is left', async () => {
        mocks.streamChatCompletion.mockResolvedValueOnce(wroteIndex).mockRejectedValue(silent('free/model'));
        const onUnanswered = vi.fn();

        const answer = await runTurn({ prompt: 'build a marketing site for phones', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [writeFile], onUnanswered });

        expect(answer).toBe(NOTICES.stoppedPartway);
        expect(answer).not.toBe(NOTICES.addedToCanvas);
        expect(onUnanswered).toHaveBeenCalledWith({ reason: 'no-answer', detail: 'provider-failed' });
        // One write, one silence, one re-route, one silence — then stop.
        expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(3);
      });

      it('restores the retry allowance after a completion — two failures minutes apart are two bad connections', async () => {
        mocks.streamChatCompletion
          .mockRejectedValueOnce(silent())
          .mockResolvedValueOnce(wroteIndex)
          .mockRejectedValueOnce(silent('free/model'))
          .mockResolvedValueOnce({ text: 'I built the marketing site.', resolvedModel: 'other/model', finishReason: 'stop', toolCalls: [] });

        const answer = await runTurn({ prompt: 'build a marketing site for phones', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [writeFile] });

        expect(answer).toBe('I built the marketing site.');
        expect(mocks.streamChatCompletion.mock.calls[3][0]).toMatchObject({ model: undefined, excludeModels: ['free/model'] });
      });

      it('asks the gateway for analysis until the turn starts building, then for a coding model', async () => {
        mocks.streamChatCompletion
          .mockResolvedValueOnce(wroteIndex)
          .mockResolvedValueOnce({ text: 'I built the marketing site.', resolvedModel: 'free/model', finishReason: 'stop', toolCalls: [] });

        await runTurn({ prompt: 'build a marketing site for phones', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [writeFile] });

        expect(mocks.streamChatCompletion.mock.calls[0][0]).toMatchObject({ role: 'plan', model: undefined });
        // The run-policy lock keeps the turn on the model that began it.
        expect(mocks.streamChatCompletion.mock.calls[1][0]).toMatchObject({ role: 'code', model: 'free/model', modelStrict: false });
        // No chosen phase → no arc stage on the wire.
        expect(mocks.streamChatCompletion.mock.calls[0][0]).not.toHaveProperty('arcStage');
      });

      it('sends the canvas’s chosen phase as the arc stage on every round-trip', async () => {
        mocks.streamChatCompletion.mockResolvedValueOnce({ text: 'Here is the plan.', resolvedModel: 'free/model', finishReason: 'stop', toolCalls: [] });

        await runTurn({ prompt: 'What should we measure?', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [], arcStage: 'measure' });

        expect(mocks.streamChatCompletion.mock.calls[0][0]).toMatchObject({ arcStage: 'measure' });
      });
    });

    it('keeps what a LOOPING model said when no other model can take over', async () => {
      mocks.streamChatCompletion.mockRejectedValue(new RepetitionLoopError({ block: 'again and again', copies: 3, kept: 'Here is the first half.' }, 'free/model'));

      const answer = await runTurn({ prompt: 'explain it', canvasSnapshot: '{"objects":[]}', persistence: 'local', canvasActions: [] });

      expect(answer).toContain('Here is the first half.');
    });
  });
});

/**
 * Operator decision: Studio is used ANONYMOUSLY. An anonymous board defaults to Local only,
 * and its turn makes ZERO API calls — no guest mint on open, no career catalogue read; the
 * answer comes from the stream (this device's model in the real config).
 */
describe('an anonymous Local-only canvas turn', () => {
  it('makes no fetch and never asks for a guest token', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    try {
      mocks.streamChatCompletion.mockReset().mockResolvedValueOnce({ text: 'Answered on this device.', toolCalls: [] });
      mocks.ensureGuestToken.mockClear();
      const answer = await runTurn({
        prompt: 'what is a canvas?',
        canvasSnapshot: '{"objects":[]}',
        persistence: 'local',
        canvasActions: [],
      });
      expect(answer).toBe('Answered on this device.');
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(mocks.ensureGuestToken).not.toHaveBeenCalled();
      // No career pack under Local only: just the three research tools a guest board gets.
      const advertised = mocks.streamChatCompletion.mock.calls[0][0].tools.map((t: { function: { name: string } }) => t.function.name);
      expect(advertised).toEqual(['builtin_web_search', 'builtin_web_fetch', 'builtin_geo_geocode']);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/**
 * Gap B: a canvas turn's catalog `runtime.*` tool is answered WHERE THE APP RUNS. With a
 * browser run held by this tab, the call reaches the browser executor and never the
 * gateway relay (which would answer "not reachable" for a run only this tab holds).
 */
describe('a canvas turn calling a built-in runtime tool', () => {
  it('routes runtime.* to the browser run held by this tab instead of relaying it', async () => {
    const brain = await import('@seanhogg/builderforce-brain-embedded');
    const actual = await vi.importActual<typeof import('@seanhogg/builderforce-brain-embedded')>('@seanhogg/builderforce-brain-embedded');
    const { publishActiveRun, withdrawActiveRun } = await import('@/lib/runTarget/activeRun');
    vi.mocked(brain.fetchMcpToolEntries).mockResolvedValueOnce([{
      extensionId: 'builtin',
      tool: 'runtime.preview_status',
      name: 'builtin_runtime_preview_status',
      description: 'Where the app is running.',
      parameters: { type: 'object', properties: { projectId: { type: 'number' } }, required: ['projectId'] },
      mutates: false,
    }]);
    vi.mocked(brain.mcpActionsFrom).mockImplementationOnce(actual.mcpActionsFrom);
    const relay = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', relay);
    const session = { targetId: 'browser' } as unknown as import('@/lib/runTarget/runTarget').RunSession;
    publishActiveRun({ projectId: '42', session, declined: [], blueprint: null });
    mocks.runBrowserRuntimeTool.mockReset().mockResolvedValueOnce({ target: 'browser', services: [] });
    try {
      mocks.streamChatCompletion.mockReset()
        .mockResolvedValueOnce({
          text: '',
          toolCalls: [{ id: 'status-1', name: 'builtin_runtime_preview_status', args: JSON.stringify({ projectId: 42 }) }],
        })
        .mockResolvedValueOnce({ text: 'The app is running in your browser.', toolCalls: [] });

      const answer = await runTurn({
        prompt: 'is my app running? check builtin_runtime_preview_status',
        canvasSnapshot: '{"objects":[]}',
        persistence: 'server',
        canvasActions: [],
      });

      expect(answer).toBe('The app is running in your browser.');
      expect(mocks.runBrowserRuntimeTool).toHaveBeenCalledOnce();
      const [run, tool, args] = mocks.runBrowserRuntimeTool.mock.calls[0];
      expect(run.session).toBe(session);
      expect(tool).toBe('runtime.preview_status');
      expect(args).toEqual({ projectId: 42 });
      expect(relay).not.toHaveBeenCalled();
    } finally {
      withdrawActiveRun('42', session);
      vi.unstubAllGlobals();
    }
  });
});
