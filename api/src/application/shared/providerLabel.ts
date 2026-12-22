export function providerLabel(slug: string, separator: string): string {
  return slug.split(/[-_]/).map((part) => part ? part[0]!.toUpperCase() + part.slice(1) : part).join(separator);
}
