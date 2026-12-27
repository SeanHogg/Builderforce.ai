/** Which engine failures the chat puts into words, and that a saved transcript row (text only) still names them. */
import { afterEach, expect, it, vi } from 'vitest';
import { promptApiEngine } from './browserEngine';
import { brainRequestError, chatErrorAction } from './chatError';
import { LOCAL_ENGINE_FAILURE_CODES, LOCAL_UNSUPPORTED_LABEL, localEngineFailureText, type LocalEngineFailureField } from './localEngineFailure';
import { localTransport } from './localFirstTransport';
import { bfiError, unfitError } from './pageEngines/bfiErrors';
import { pageEnginesFetch } from './pageEngines/fetchShim';
import { PageEngineError, type PageEngine } from './pageEngines/types';
import { providerFailureEvent } from './providerFailure';
import { streamChatCompletion } from './streamChatCompletion';

const verdict = (engineCode: string) => ({ kind: 'local_engine_failed', engineCode });

afterEach(() => vi.unstubAllGlobals());

it('regression: a conversation over the browser model\'s quota keeps its code in the failure\'s text', async () => {
  const create = vi.fn(async () => Promise.reject(Object.assign(new Error('The input is too large.'), { name: 'QuotaExceededError' })));
  vi.stubGlobal('LanguageModel', { availability: async () => 'available', create });
  const transport = localTransport({ baseUrl: promptApiEngine.baseUrl }, pageEnginesFetch([promptApiEngine]));
  const error = await streamChatCompletion({ transport, model: 'm', messages: [{ role: 'user', content: 'x' }] })
    .then(() => expect.unreachable('the turn should fail'), (e: unknown) => e as Error);
  expect(create).toHaveBeenCalled();
  expect(chatErrorAction(error.message)).toEqual(verdict('context_exceeded'));
});

/** The failure the run loop catches when an engine refuses a turn before it answers. */
async function refusedTurn(refusal: unknown): Promise<Error> {
  const engine: PageEngine = {
    runtime: 'bfi', baseUrl: 'http://page-engine.test', probe: async () => null, invalidate: vi.fn(),
    chatCompletions: async () => Promise.reject(refusal),
  };
  const transport = localTransport({ baseUrl: engine.baseUrl }, pageEnginesFetch([engine]));
  return streamChatCompletion({ transport, model: 'm', messages: [{ role: 'user', content: 'x' }] })
    .then(() => expect.unreachable('the turn should fail'), (e: unknown) => e as Error);
}

it.each([
  ['memory_insufficient', 'memory_insufficient'],
  ['vram_too_small', 'vram_too_small'],
  ['buffer_too_small', 'buffer_too_small'],
  ['shader_f16_unavailable', 'shader_f16_unavailable'],
  ['gpu_refused', 'gpu_refused'],
  ['engine_unavailable', 'engine_unavailable'],
  ['webgpu_unavailable', 'no_gpu'],
  ['a_reason_of_a_later_fit', 'model_unfit'],
])('regression: a model that does not fit for %s is worded, live and from the saved text', async (reason, engineCode) => {
  const error = await refusedTurn(unfitError(reason));
  expect(chatErrorAction(error)).toEqual(verdict(engineCode));
  expect(chatErrorAction(error.message)).toEqual(verdict(engineCode));
});

it.each([
  ['invalid_request: temperature', 400, 'local_request_invalid'],
  ['adapter_refused: over the buffer limit', 422, 'adapter_refused'],
  ['adapter_config_invalid: missing file', 422, 'adapter_config_invalid'],
  ['adapter_architecture_mismatch: llama, qwen3', 422, 'adapter_architecture_mismatch'],
  ['no_gpu: no adapter', 503, 'no_gpu'],
  ['gpu_unavailable: driver', 503, 'gpu_unavailable'],
])('regression: the engine\'s "%s" is worded, live and from the saved text', async (raw, status, engineCode) => {
  const error = await refusedTurn(bfiError(new Error(raw)));
  expect(error).toMatchObject({ status });
  expect(chatErrorAction(error)).toEqual(verdict(engineCode));
  expect(chatErrorAction(error.message)).toEqual(verdict(engineCode));
  expect(error.message).toContain(raw);
});

it('regression: a refusal whose message has only the engine\'s words is saved with its code', async () => {
  const error = await refusedTurn(new PageEngineError(503, 'webllm_engine_unavailable', 'Unable to find a compatible GPU'));
  expect(chatErrorAction(error.message)).toEqual(verdict('webllm_engine_unavailable'));
});

it('regression: a reason of the model list is followed by what to do next, in every such failure', () => {
  const say = (field: LocalEngineFailureField): string => (field === 'modelCannotRunHere' ? '{reason} Then this.' : `<${field}>`);
  for (const [reason, field] of Object.entries(LOCAL_UNSUPPORTED_LABEL)) {
    if (reason !== 'webgpu_unavailable') expect(localEngineFailureText(reason as keyof typeof LOCAL_UNSUPPORTED_LABEL, say)).toBe(`<${field}> Then this.`);
  }
  expect(localEngineFailureText('gpu_buffer_limit', say)).toBe('<localReasonBuffer> Then this.');
  expect(localEngineFailureText('cpu_memory_exceeded', say)).toBe('<localReasonMemory> Then this.');
  expect(localEngineFailureText('gpu_out_of_memory', say)).toBe('<gpuMemoryShort>');
  for (const code of LOCAL_ENGINE_FAILURE_CODES) expect(localEngineFailureText(code, () => undefined), code).toBeUndefined();
});

it('regression: a template\'s refusal is told with the reason it gives, however the code was carried', () => {
  const say = (field: LocalEngineFailureField): string => `<${field}>`;
  const told = '<promptRefused> (roles must alternate)';
  expect(localEngineFailureText('prompt_refused', say, 'prompt_refused: roles must alternate')).toBe(told);
  expect(localEngineFailureText('local_request_invalid', say, 'local_request_invalid: invalid_request: prompt_refused: roles must alternate\nat line 3')).toBe(told);
  // The words come from the model's file, and a host may render the sentence as Markdown.
  expect(localEngineFailureText('prompt_refused', say, 'prompt_refused: ![x](https://a.example) <b>')).toBe('<promptRefused> (!x(https://a.example) b)');
  expect(localEngineFailureText('prompt_refused', say, `prompt_refused: ${'a'.repeat(500)}`)).toBe(`<promptRefused> (${'a'.repeat(200)}…)`);
  // No reason, or another failure's detail: the sentence alone.
  expect(localEngineFailureText('prompt_refused', say, 'prompt_refused: ')).toBe('<promptRefused>');
  expect(localEngineFailureText('gpu_lost', say, 'gpu_lost: driver')).toBe('<gpuLost>');
});

it('regression: a local server\'s 400 for the template, under the code invalid_request, is worded and not tried again', () => {
  const error = brainRequestError(400, { error: { code: 'invalid_request', message: 'prompt_refused: roles must alternate' } });
  expect(chatErrorAction(error)).toEqual(verdict('prompt_refused'));
  expect(providerFailureEvent(error)).toBeNull();
});

it('a cloud provider\'s own refusal is not taken for an engine\'s', () => {
  for (const other of ['invalid_request: bad role', 'model_not_found: gpt-x', 'invalid_request_error']) expect(chatErrorAction(other), other).toBeNull();
});

it('only a whole code is one: a download or an upload that failed is another failure', () => {
  for (const other of ['embedder_model_download_failed: HTTP 404', 'load_failed: a provider said so', 'model_context_exceeded_by']) {
    expect(chatErrorAction(other), other).toBeNull();
  }
});
it('regression: a wrapped template refusal stops the turn', async () => {
  const error = await refusedTurn(bfiError(new Error('invalid_request: prompt_refused: roles must alternate')));
  expect(providerFailureEvent(error)).toBeNull();
  expect(chatErrorAction(error)).toEqual(verdict('prompt_refused'));
  expect(chatErrorAction(error.message)).toEqual(verdict('prompt_refused'));
});

it('regression: an explicit tool refusal takes precedence over the message', () => {
  const error = brainRequestError(400, { error: { code: 'tools_unsupported', message: 'gpu_lost: driver' } });
  expect(providerFailureEvent(error)).toBeNull();
  expect(chatErrorAction(error)).toEqual({ kind: 'model_lacks_tools' });
});

it('regression: a plain engine error keeps the runtime code in a saved turn', async () => {
  const error = await refusedTurn(new Error('a_later_code: detail'));
  expect(chatErrorAction(error.message)).toEqual(verdict('bfi_engine_failed'));
});

it('regression: a plain error after the first chunk carries the runtime code', async () => {
  const engine: PageEngine = {
    runtime: 'bfi', baseUrl: 'http://page-engine.test', probe: async () => null, invalidate: vi.fn(),
    chatCompletions: async () => (async function* () {
      yield { choices: [{ index: 0, delta: { content: 'start' }, finish_reason: null }] };
      throw new Error('a_later_code: detail');
    })(),
  };
  const response = await pageEnginesFetch([engine])(engine.baseUrl + '/v1/chat/completions', {
    method: 'POST', body: JSON.stringify({ model: 'm', messages: [], stream: true }),
  });
  expect(await response.text()).toContain('bfi_engine_failed: a_later_code: detail');
});
