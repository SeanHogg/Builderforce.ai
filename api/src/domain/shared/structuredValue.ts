export function structuredValue(text: string): unknown {
  const trimmed = text.trimStart();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return text;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Deliberate: bad JSON becomes the raw string, which every reader refuses.
    return text;
  }
}
