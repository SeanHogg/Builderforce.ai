import type { EmbeddingsCreateParams, EmbeddingsResponse } from '../domain/types';
import { ApiResource } from './ApiResource';
import { splitTransportOptions } from './transportOptions';

export class EmbeddingsApi extends ApiResource {
  /**
   * Create one or more text embeddings. Wired to OpenRouter (default model
   * `nvidia/llama-nemotron-embed-vl-1b-v2:free`). Override via `model`.
   */
  create(params: EmbeddingsCreateParams): Promise<EmbeddingsResponse> {
    const { body, request } = splitTransportOptions(params);
    return this.http.postJson<EmbeddingsResponse>('/llm/v1/embeddings', body, request);
  }
}
