/** `identifier` as a literal in a regex search — `$scope` must not read as end-of-line. */
export function escapeRegex(identifier: string): string {
  return identifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
