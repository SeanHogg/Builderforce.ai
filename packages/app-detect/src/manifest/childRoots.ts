const namePattern = /^[a-z][a-z0-9-]*$/;
const rootPattern = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*$/;

/** The mapping is an explicit file grant. Root paths must be canonical and disjoint. */
export function readChildRoots(manifest: object): { roots?: Record<string, string>; issue?: string } {
  if (!('children' in manifest)) return {};
  const value = manifest.children;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { issue: 'children' };
  const mounts = new Set<string>();
  for (const [id, root] of Object.entries(value)) {
    const field = 'children.' + id;
    if (!namePattern.test(id) || typeof root !== 'string' || !rootPattern.test(root)) return { issue: field + ' (invalid id or root)' };
    const prefix = root + '/';
    if ([...mounts].some(path => prefix.startsWith(path) || path.startsWith(prefix))) return { issue: field + ' (overlapping roots)' };
    mounts.add(prefix);
  }
  return { roots: value as Record<string, string> };
}
