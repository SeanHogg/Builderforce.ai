export function storageStatusForError(error: unknown): 'quota-exceeded' | 'corrupt' | 'unavailable' {
  const name = error instanceof DOMException ? error.name : undefined;
  const message = error instanceof Error ? error.message : String(error);
  if (name === 'QuotaExceededError' || /quota/i.test(message)) return 'quota-exceeded';
  if (/local_first_snapshot_corrupt/.test(message)) return 'corrupt';
  return 'unavailable';
}
