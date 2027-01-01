import { cleanByoVendors } from '@builderforce/model-catalog';

interface Snapshot { vendors: string[]; pending: boolean }

/** A replaceable preference needs only the latest pending edit, including an explicit [] reset.
 * Persist vendor IDs only. A cached selection never establishes entitlement or supplies a key. */
export function createByoPreference(port: {
  scope(): string | undefined;
  read(key: string): unknown;
  write(key: string, value: Snapshot): PromiseLike<void>;
  send(vendors: string[]): Promise<unknown>;
  unreachable(error: unknown): boolean;
}) {
  const key = () => {
    const scope = port.scope();
    return scope ? 'builderforce.byoOrder.' + scope : undefined;
  };
  const read = (id: string) => {
    const raw = port.read(id) as Partial<Snapshot> | undefined;
    return { vendors: cleanByoVendors(raw?.vendors), pending: raw?.pending === true };
  };
  // Capture this before starting a GET. An edit may finish while the response
  // is in flight, at which point the pending flag alone cannot detect stale data.
  let revision = 0;
  let tail = Promise.resolve();
  function serial(work: () => Promise<void>) {
    const done = tail.then(work);
    // The caller gets `done` and its failure; the next piece of work only waits for this one to settle.
    tail = done.then(() => undefined, () => undefined);
    return done;
  }
  async function flush(id: string) {
    const value = read(id);
    if (!value.pending || id !== key()) return;
    try {
      await port.send(value.vendors);
    } catch (error) {
      if (port.unreachable(error)) return;
      throw error;
    }
    revision++;
    if (JSON.stringify(read(id)) === JSON.stringify(value)) await port.write(id, { ...value, pending: false });
  }
  return {
    scope: key,
    cached() {
      const id = key();
      return id ? read(id).vendors : [];
    },
    beginRead() {
      return { id: key(), revision: ++revision };
    },
    refresh(request: { id: string | undefined; revision: number }, cloud: unknown) {
      const { id } = request;
      return serial(async () => {
        if (!id || id !== key()) return;
        if (request.revision !== revision) return;
        if (read(id).pending) return flush(id);
        await port.write(id, { vendors: cleanByoVendors(cloud), pending: false });
      });
    },
    save(vendors: string[]) {
      revision++;
      const id = key();
      return serial(async () => {
        if (!id || id !== key()) return;
        const previous = read(id);
        await port.write(id, { vendors: cleanByoVendors(vendors), pending: true });
        try { await flush(id); }
        catch (error) { await port.write(id, previous); throw error; }
      });
    },
    retry() {
      const id = key();
      return serial(async () => { if (id) await flush(id); });
    },
  };
}
