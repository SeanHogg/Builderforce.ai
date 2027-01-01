import { ASSET_MAX_BYTES, ASSET_MAX_MODEL_BYTES, ASSET_MAX_VIDEO_BYTES, assetMaxBytes, modelMimeType } from '@builderforce/asset-limits';
import { describe, expect, it } from 'vitest';
import { isAllowedAsset, readAssetByKey, readTenantAsset, storeTenantAsset } from './tenantAssetStore';

const actor = { tenantId: 7, userId: 'u1' };
const file = (name: string, type: string, size = 10): File => ({ name, type, size, stream: () => new ReadableStream() }) as unknown as File;

/** An R2 stand-in that keeps the stored metadata, as the real one does. */
function bucket(): R2Bucket {
  const objects = new Map<string, { contentType: string; contentDisposition?: string }>();
  return {
    put: async (key: string, _body: unknown, options: { httpMetadata: { contentType: string } }) => { objects.set(key, options.httpMetadata); },
    get: async (key: string) => (objects.has(key) ? { body: 'x', httpMetadata: objects.get(key)! } : null),
  } as unknown as R2Bucket;
}

describe('the model file limits', () => {
  it.each([
    ['chair.glb', 'model/gltf-binary'], ['chair.GLTF', 'model/gltf+json'], ['chair.obj', 'model/obj'],
    ['chair.stl', 'model/stl'], ['chair.step', 'model/step'], ['chair.stp', 'model/step'],
  ])('reads %s as a model whatever undecided type it came with', (name, type) => {
    for (const claimed of ['', 'application/octet-stream', 'application/octet-stream; x=1']) expect(modelMimeType(claimed, name)).toBe(type);
    expect(assetMaxBytes('', name)).toBe(ASSET_MAX_MODEL_BYTES);
  });

  it('never takes a declared picture, video or page for a model', () => {
    for (const claimed of ['image/png', 'video/mp4', 'text/html', 'image/svg+xml']) expect(modelMimeType(claimed, 'chair.glb')).toBeNull();
    expect(modelMimeType('application/octet-stream', 'glb')).toBeNull();
    expect(modelMimeType('', 'x.constructor')).toBeNull();
  });

  it('keeps the other ceilings', () => {
    expect(assetMaxBytes('image/png', 'a.png')).toBe(ASSET_MAX_BYTES);
    expect(assetMaxBytes('video/mp4', 'a.mp4')).toBe(ASSET_MAX_VIDEO_BYTES);
  });
});

describe('storing a 3D model', () => {
  it.each([false, true])('regression: a model over 10 MB is stored, up to 50 MB (private: %s)', async (isPrivate) => {
    const store = (size: number) => storeTenantAsset(bucket(), file('chair.glb', '', size), actor, { private: isPrivate });
    expect(await store(ASSET_MAX_MODEL_BYTES)).toMatchObject({ type: 'model/gltf-binary' });
    expect(await store(ASSET_MAX_MODEL_BYTES + 1)).toEqual({ error: 'too-large', maxBytes: ASSET_MAX_MODEL_BYTES });
  });

  it.each([false, true])('is served as an unsniffed download under its own type (private: %s)', async (isPrivate) => {
    const b = bucket();
    const stored = await storeTenantAsset(b, file('chair.glb', 'application/octet-stream'), actor, { private: isPrivate });
    if (!('key' in stored)) throw new Error('the model was refused');
    const response = (isPrivate ? await readTenantAsset(b, stored.key, 7) : await readAssetByKey(b, stored.key)) as Response;
    expect(response.headers.get('Content-Type')).toBe('model/gltf-binary');
    expect(response.headers.get('Content-Disposition')).toBe('attachment');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('still refuses a page that only calls itself a model', async () => {
    expect(isAllowedAsset('text/html', 'chair.glb')).toBe(false);
    expect(await storeTenantAsset(bucket(), file('chair.glb', 'text/html'), actor)).toMatchObject({ error: 'type-not-allowed' });
  });
});
