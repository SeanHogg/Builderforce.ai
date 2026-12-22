import type { IngestEvent } from '../../application/contributors/activityIngest';

export const g = (o: unknown, k: string): unknown => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined);
export const gs = (o: unknown, k: string): string | null => { const v = g(o, k); return typeof v === 'string' ? v : null; };

export function repoNames(p: Record<string, unknown>): { full: string | null; short: string | null } {
  const repo = g(p, 'repository');
  return { full: gs(repo, 'full_name'), short: gs(repo, 'name') };
}

export function branchCommits(p: Record<string, unknown>, { full, short }: ReturnType<typeof repoNames>, useLogin: boolean): IngestEvent[] {
  const ref = gs(p, 'ref');
  if (ref && !ref.startsWith('refs/heads/')) return [];
  const commits = Array.isArray(g(p, 'commits')) ? (g(p, 'commits') as Array<Record<string, unknown>>) : [];
  return commits.map((ci) => {
    const author = g(ci, 'author');
    const login = useLogin ? gs(author, 'username') : null;
    const email = gs(author, 'email');
    const message = gs(ci, 'message') ?? '';
    return {
      eventType: 'commit',
      externalId: gs(ci, 'id'),                       // commit SHA
      contributorExternalId: login ?? email,          // GH login, else email
      authorDisplayName: gs(author, 'name'),
      authorEmail: email,
      repositoryName: short,
      repositoryFullName: full,
      title: (message.split('\n')[0] ?? '').slice(0, 500),
      url: gs(ci, 'url'),
      occurredAt: gs(ci, 'timestamp') ?? new Date().toISOString(),
    } satisfies IngestEvent;
  });
}
