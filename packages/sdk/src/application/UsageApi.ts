import type { UsageGetParams, UsageResponse } from '../domain/types';
import { ApiResource } from './ApiResource';

export class UsageApi extends ApiResource {
  get(params: UsageGetParams = {}): Promise<UsageResponse> {
    const query = typeof params.days === 'number' ? `?days=${encodeURIComponent(String(params.days))}` : '';
    return this.http.getJson<UsageResponse>(`/llm/v1/usage${query}`);
  }
}
