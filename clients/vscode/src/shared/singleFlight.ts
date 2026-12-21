// Share only an outstanding read. Separate instances isolate unrelated consumers.
export function singleFlight<T>() {
  const pending = new Map<string, Promise<T>>();
  return (key: string, read: () => Promise<T>): Promise<T> => {
    const held = pending.get(key);
    if (held) return held;
    const run = (async () => read())().finally(() => {
      if (pending.get(key) === run) pending.delete(key);
    });
    pending.set(key, run);
    return run;
  };
}
