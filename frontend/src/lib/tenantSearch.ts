import { apiRequestStream } from './apiClient';
import { jsonOrThrow } from './apiEnvelope';

export async function tenantSearch<T>(path: string, query: string, limit: number, fallback: string): Promise<T[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (query) params.set('q', query);
  const res = await apiRequestStream(path + '?' + params, { auth: 'tenant' });
  return (await jsonOrThrow<{ rows: T[] }>(res, fallback)).rows;
}
