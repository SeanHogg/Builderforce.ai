export function connectionField(fields: Record<string, string>, key: string, label: string,
  Issue: new (message: string, status: number, retryable: boolean) => Error): string {
  const value = (fields[key] ?? '').trim();
  if (!value) throw new Issue(`This connection is missing ${label}. Add it to the connection and try again.`, 409, false);
  return value;
}
