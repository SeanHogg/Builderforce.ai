import { describe, expect, it } from 'vitest';
import { ApiResource } from './ApiResource';
import { ModelsApi } from './ModelsApi';
import { UsageApi } from './UsageApi';
import { EmbeddingsApi } from './EmbeddingsApi';
import { ImagesApi } from './ImagesApi';
import { ChatCompletionsApi } from './ChatCompletionsApi';
import type { HttpClient } from '../infrastructure/httpClient';

describe('ApiResource', () => {
  it('regression: every REST resource is built from one http client through the one base', () => {
    const http = { getJson: async () => ({ called: true }) } as unknown as HttpClient;
    for (const Resource of [ModelsApi, UsageApi, EmbeddingsApi, ImagesApi, ChatCompletionsApi]) {
      const api = new Resource(http);
      expect(api).toBeInstanceOf(ApiResource);
      expect((api as unknown as { http: HttpClient }).http).toBe(http);
    }
  });
});
