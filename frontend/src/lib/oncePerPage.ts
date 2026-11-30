import { apiRequest } from '@/lib/apiClient';

/** A public read made once per page load (every caller shares it) and retried after a failure. */
export function oncePerPage<T>(path: string): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    pending ??= apiRequest<T>(path, { auth: 'none' }).catch((error) => { pending = null; throw error; });
    return pending;
  };
}
