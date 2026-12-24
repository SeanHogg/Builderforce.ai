# Documents service

The API calls the Documents Worker through its `DOCUMENTS` binding. The Worker owns rendering, watermarking and extraction. The [implementation record](../../DONE.md#documents-service-implementation) lists the source, tests and deployment wiring.

## Remaining acceptance

- Verify a document request through the pinned WebContainer runtime from the API to the sibling Worker on a clean manifest install. The sibling runtime repository implements Wrangler service bindings in `packages/browser/src/runtimes/workers/workersProvider.ts` and has a `serviceBindings.test.ts` fixture.
- Record the clean install and release evidence under REL-G015 in the [gap register](../../ROADMAP.md#consolidated-gap-register).
