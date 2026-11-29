/**
 * The `bfi` Web Worker, identical to the web app's (`frontend/src/lib/brain/bfi.worker.ts`):
 * everything it does is brain-embedded's `runBfiWorker`.
 */
import { runBfiWorker } from '@seanhogg/builderforce-brain-embedded/bfi';

runBfiWorker();
