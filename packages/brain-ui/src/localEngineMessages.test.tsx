/** Every on-device engine failure is told in a sentence, in the banner and in the transcript row: never its code. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  LOCAL_ENGINE_FAILURE_CODES, PageEngineError, chatErrorAction, localTransport, pageEnginesFetch, streamChatCompletion, type PageEngine,
} from '@seanhogg/builderforce-brain-embedded';
import { ChatErrorBanner, DEFAULT_CHAT_ERROR_LABELS } from './ChatErrorBanner';
import { chatErrorMessage } from './chatErrorMessage';
import { DEFAULT_LOCAL_MODEL_LABELS, LOCAL_UNSUPPORTED_LABEL } from './localModels/labels';
import { ErrorRow } from './timeline/StepRows';
import { timelineLabelsFrom } from './timelineCatalog';

const labels = DEFAULT_CHAT_ERROR_LABELS;
const asMarkup = (text: string): string => renderToStaticMarkup(<>{text}</>);

/** The error the run loop catches when an engine fails with `code` after `words` were streamed. */
async function streamedFailure(code: string, status: number, words: string[]): Promise<Error> {
  const engine: PageEngine = {
    runtime: 'bfi',
    baseUrl: 'http://page-engine.test',
    probe: async () => null,
    invalidate: vi.fn(),
    chatCompletions: async () => (async function* () {
      for (const content of words) yield { choices: [{ index: 0, delta: { content }, finish_reason: null }] };
      throw new PageEngineError(status, code, `${code}: said by the engine`);
    })(),
  };
  const transport = localTransport({ baseUrl: engine.baseUrl }, pageEnginesFetch([engine]));
  return streamChatCompletion({ transport, model: 'm', messages: [{ role: 'user', content: 'x' }] }).then(
    () => expect.unreachable('the turn should fail'),
    (e: unknown) => e as Error,
  );
}

describe('an engine failure, from the stream to the reader', () => {
  it.each([
    ['webgpu_unavailable', 503, ['Hel'], labels.engineDetached],
    ['webgpu_unavailable', 503, [], labels.engineDetached],
    ['gpu_out_of_memory', 503, [], labels.gpuMemoryShort],
    ['cpu_memory_exceeded', 503, [], `${DEFAULT_LOCAL_MODEL_LABELS.localReasonMemory} Pick another model.`],
    ['context_exceeded', 413, [], labels.conversationTooLong],
    ['bfi_load_failed', 503, [], labels.modelLoadFailed],
    ['architecture_unsupported', 503, [], DEFAULT_LOCAL_MODEL_LABELS.localReasonArchitecture],
    ['gpu_buffer_limit', 503, [], `${DEFAULT_LOCAL_MODEL_LABELS.localReasonBuffer} Pick another model.`],
    ['memory_insufficient', 503, [], `${DEFAULT_LOCAL_MODEL_LABELS.localReasonMemory} Pick another model.`],
    ['vram_too_small', 503, [], `${DEFAULT_LOCAL_MODEL_LABELS.localReasonVram} Pick another model.`],
    ['no_gpu', 503, [], `${DEFAULT_LOCAL_MODEL_LABELS.localReasonWebgpu} Pick another model.`],
    ['adapter_refused', 422, [], labels.modelLoadFailed],
    ['bfi_engine_failed', 500, ['Hel'], labels.engineFailed],
    ['prompt_refused', 400, [], `${labels.promptRefused} (said by the engine)`],
  ])('regression: %s (%i) after %j', async (code, status, words, sentence) => {
    const error = await streamedFailure(code, status, words);
    const banner = renderToStaticMarkup(<ChatErrorBanner error={error.message} action={chatErrorAction(error)} onDismiss={() => undefined} />);
    const row = renderToStaticMarkup(
      <ErrorRow node={{ key: 'e', kind: 'error', ts: 0, order: 0, label: 'agent.run', message: error.message }} labels={timelineLabelsFrom(() => undefined)} />,
    );
    for (const html of [banner, row]) {
      expect(html).toContain(asMarkup(sentence));
      expect(html).not.toContain(code);
    }
  });

  it('regression: a GPU short of memory just now is not said to be too small for the model', () => {
    const raw = 'gpu_out_of_memory: weight upload';
    expect(chatErrorMessage(raw, chatErrorAction(raw), labels)).toBe(
      "The GPU doesn't have enough free memory for this model right now. Close other apps that use the GPU and try again in a few minutes, or pick another model.",
    );
  });

  it('regression: the model list keeps the short reason, the chat adds what to do next', () => {
    expect(DEFAULT_LOCAL_MODEL_LABELS.localReasonMemory).toBe('Needs more memory than this device has to run without a GPU.');
    const said = chatErrorMessage('x', { kind: 'local_engine_failed', engineCode: 'cpu_memory_exceeded' }, { ...labels, localReasonMemory: 'Grund.', modelCannotRunHere: '{reason} Weiter.' });
    expect(said).toBe('Grund. Weiter.');
  });

  it('regression: no code the chat knows is shown raw', () => {
    for (const code of LOCAL_ENGINE_FAILURE_CODES) {
      const raw = `${code}: detail`;
      expect(chatErrorMessage(raw, chatErrorAction(raw), labels), code).not.toContain(code);
    }
  });
});

it("regression: a model the GPU refused is said to be refused, not that the device has no GPU", () => {
  expect(DEFAULT_LOCAL_MODEL_LABELS[LOCAL_UNSUPPORTED_LABEL.gpu_refused]).toBe("This device's GPU can't run this model.");
});
