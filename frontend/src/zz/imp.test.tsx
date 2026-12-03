import { it } from 'vitest';
it('imports', async () => {
  let t = Date.now();
  await import('@builderforce/creation-canvas-contract'); console.log('ZZ contract', Date.now()-t); t = Date.now();
  await import('@builderforce/write-outbox'); console.log('ZZ outbox', Date.now()-t); t = Date.now();
  await import('@builderforce/interaction-contract'); console.log('ZZ inter', Date.now()-t); t = Date.now();
  await import('@builderforce/api-errors'); console.log('ZZ apierr', Date.now()-t);
}, 300000);
