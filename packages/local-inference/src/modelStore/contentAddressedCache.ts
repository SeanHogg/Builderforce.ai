import { Sha256 } from '@seanhogg/builderforce-memory/retrieval';

const ADDRESS = 'x-builderforce-model-content';
const PREFIX = 'https://weights.builderforce.invalid/';
const localWrites = new Map<string, Promise<void>>();

/** Serialize alias publication and collection with other tabs. Node/test hosts have one JS realm. */
async function mutate<T>(name: string, operation: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) return navigator.locks.request(name, operation);
  if ('location' in globalThis) throw new Error('model_cache_lock_unavailable');
  const predecessor = localWrites.get(name) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  localWrites.set(name, gate);
  try {
    await predecessor;
    return await operation();
  } finally {
    release();
    if (localWrites.get(name) === gate) localWrites.delete(name);
  }
}

export function contentAddressedCache(storage: () => CacheStorage, bucket: string) {
  const blobsName = bucket + '-sha256';

  async function collect(aliases: Cache, blobs: Cache) {
    const used = new Set<string>();
    for (const key of await aliases.keys()) {
      const address = (await aliases.match(key.url))?.headers.get(ADDRESS);
      if (address) used.add(address);
    }
    for (const key of await blobs.keys()) {
      if (!used.has(key.url)) await blobs.delete(key.url);
    }
  }

  return {
    async match(key: string): Promise<Response | undefined> {
      const caches = storage();
      if (!await caches.has(bucket)) return undefined;
      const aliases = await caches.open(bucket);
      for (;;) {
        const alias = await aliases.match(key);
        const address = alias?.headers.get(ADDRESS);
        if (!address) return alias; // Existing, pre-content-addressed weights.
        const blob = await (await caches.open(blobsName)).match(address);
        if (blob) return new Response(blob.body, { headers: alias!.headers });
        // A concurrent replacement may have just collected the old blob.
        if ((await aliases.match(key))?.headers.get(ADDRESS) === address) return undefined;
      }
    },

    /** `verifiedSha256`: the digest `body` already checks itself against (port.ts `putStream`); absent = hashed here. */
    put(key: string, body: ReadableStream<Uint8Array>, headers: Record<string, string>, verifiedSha256?: string) {
      return mutate(blobsName, async () => {
        const caches = storage();
        const aliases = await caches.open(bucket);
        const blobs = await caches.open(blobsName);
        // An interrupted renderer can leave an unpublished stage or blob.
        await collect(aliases, blobs);
        const stage = PREFIX + 'stage/' + crypto.randomUUID();
        const hash = verifiedSha256 ? undefined : new Sha256();
        try {
          const staged = hash ? body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, controller) { hash.update(chunk); controller.enqueue(chunk); },
          })) : body;
          // A body that errors — short, or not matching its artifact digest (`download.ts`
          // pipes every artifact file through `verifyingTransform`) — rejects this put, so the
          // alias below is never published and `collect` drops the stage: an unverified file
          // never counts as cached.
          await blobs.put(stage, new Response(staged));
          const digest = verifiedSha256 ?? hash!.hex();
          const address = PREFIX + 'sha256/' + digest;
          if (!await blobs.match(address)) {
            const complete = await blobs.match(stage);
            if (!complete) throw new Error('model_stage_evicted');
            await blobs.put(address, complete);
          }
          // Publish only once the complete, immutable blob is durable.
          await aliases.put(key, new Response(null, { headers: { ...headers, [ADDRESS]: address } }));
        } finally {
          await collect(aliases, blobs);
        }
      });
    },

    delete(key: string) {
      return mutate(blobsName, async () => {
        const caches = storage();
        if (!await caches.has(bucket)) return;
        const aliases = await caches.open(bucket);
        await aliases.delete(key);
        if (await caches.has(blobsName)) await collect(aliases, await caches.open(blobsName));
      });
    },
  };
}
