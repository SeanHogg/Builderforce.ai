import { apiRequest } from './apiClient';

export const post = <T>(path: string, payload?: unknown): Promise<T> =>
  apiRequest<T>(path, { method: 'POST', ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) });
