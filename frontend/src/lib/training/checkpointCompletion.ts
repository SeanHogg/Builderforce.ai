import { EvermindModelPackage } from '@seanhogg/builderforce-memory-engine';
import type { AiForwardRequest } from '@seanhogg/builderforce-webcontainers/app';
import { loadTrainingServiceArtifact, type TrainingServiceRef } from './trainingServiceAdapter';

interface CompletionBody { messages?: Array<{ content?: unknown }>; max_tokens?: number; temperature?: number }

/** Local inference reads only the checkpoint selected by the host's authenticated manifest grant. */
export async function* checkpointCompletion(ref: TrainingServiceRef, modelId: string, request: AiForwardRequest): AsyncGenerator<Uint8Array> {
  const body: CompletionBody = JSON.parse(new TextDecoder().decode(request.body));
  if (!Array.isArray(body.messages) || !body.messages.length || body.messages.some(message => typeof message?.content !== 'string')) {
    throw new Error('Local inference requires text messages.');
  }
  if (body.temperature !== undefined && (!Number.isFinite(body.temperature) || body.temperature < 0 || body.temperature > 2)) {
    throw new Error('Local inference temperature must be between 0 and 2.');
  }
  const prompt = body.messages.map(message => message.content).join('\n');
  const maxNewTokens = body.max_tokens ?? 16;
  if (!prompt.length || prompt.length > 2048 || !Number.isInteger(maxNewTokens) || maxNewTokens < 1 || maxNewTokens > 64) {
    throw new Error('Local inference accepts up to 2048 prompt characters and 1 to 64 completion tokens.');
  }
  const artifact = await loadTrainingServiceArtifact(ref);
  const pkg = EvermindModelPackage.fromBlob(artifact.evermindPackage);
  const tokenizer = pkg.loadTokenizer();
  if (!tokenizer) throw new Error('The local checkpoint has no tokenizer.');
  const model = pkg.loadLM();
  const tokens = tokenizer.encode(prompt);
  if (!tokens.length) throw new Error('The local checkpoint could not encode the prompt.');
  const encoder = new TextEncoder();
  const base = { id: crypto.randomUUID(), created: Math.floor(Date.now() / 1000), model: modelId };
  if (!request.stream) {
    const output = model.generate(tokens, { maxNewTokens, temperature: body.temperature ?? 0 });
    const content = tokenizer.decode(output);
    yield encoder.encode(JSON.stringify({ ...base, object: 'chat.completion',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'length' }],
      usage: { prompt_tokens: tokens.length, completion_tokens: output.length, total_tokens: tokens.length + output.length },
    }));
    return;
  }
  const event = (delta: object, finish_reason: string | null) => encoder.encode('data: ' + JSON.stringify({
    ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }],
  }) + '\n\n');
  yield event({ role: 'assistant' }, null);
  const generated: number[] = [];
  let emitted = '';
  for (let step = 0; step < maxNewTokens; step++) {
    const next = model.generate(tokens, { maxNewTokens: 1, temperature: body.temperature ?? 0 })[0]!;
    generated.push(next);
    tokens.push(next);
    // Hold an incomplete UTF-8 character until its remaining byte tokens arrive.
    const decoded = tokenizer.decode(generated);
    const text = step + 1 < maxNewTokens ? decoded.replace(/\uFFFD+$/, '') : decoded;
    if (text.length > emitted.length) yield event({ content: text.slice(emitted.length) }, null);
    emitted = text;
  }
  yield event({}, 'length');
  yield encoder.encode('data: [DONE]\n\n');
}

