# Documents service — end-state design

Status: decided by the user 2026-12-05 ("the better design is to have a service for the document generations"). Not yet built.

## Why

The api Worker bundles every document library on every request path:

| Library | Source bytes | Used by |
|---|---|---|
| unpdf (pdf.js) | 1.7 MB | PDF text extraction (`@builderforce/agent-tools/documents` → `resumeExtract.ts`, knowledge uploads) |
| pdf-lib (+ fonts, upng) | ~1.0 MB | `security/documentWatermark.ts` (data-room watermarking) |
| pptxgenjs (+ jszip) | ~0.7 MB | `office/pptxPresentation.ts` → deck render, slides export, RFP branding |
| in-house writers | ~90 KB | `office/{docx,pdf,xlsx}Writer.ts`, `slidesRenderer.ts`, `docxSourceWriter.ts`, `markdownBlocks.ts`, `pdfFonts.ts` |

About 3.5 MB of the api bundle is serving a few low-frequency routes. It also caused a blocker: pdf.js contains a 4,328-term comma expression that overflows esbuild-wasm's stack in the in-browser launch.

## End state

```
api (Worker)                              documents (Worker, new)
  application/documents/DocumentsPort.ts    src/index.ts         (Hono, 4 routes)
  infrastructure/documents/                 depends on packages/documents
    serviceBindingDocumentsClient.ts
  env.DOCUMENTS (service binding) ───────►  POST /render     {format, markdown|slides|rows, theme} → bytes
                                            POST /watermark  {bytes, mime, label} → bytes
                                            POST /extract    {bytes, mime} → {text, pages, ...}
                                            GET  /health

packages/documents (new, source-only)       ONE owner of document code:
  render/  ← moved from api/src/application/office/*
  watermark/ ← moved from api/src/application/security/documentWatermark.ts
  extract/ ← re-exports @builderforce/agent-tools/documents (no copy)
packages/document-contract (new)            request/response types + zod schemas, shared by api and documents
```

### Rules
- **One owner.** The writer code moves out of `api/src/application/office`. It is not copied, and the api is left with no copy (consolidate = extract + delete). The extraction code stays in `agent-tools`, its existing owner. The documents Worker hosts that code; it does not fork it.
- **One port.** Every api caller goes through `DocumentsPort`:
  - `exportRoutes.ts`
  - `invoicePdf.ts`
  - `rfpBranding.ts`
  - `deck/render/GenerativeRenderer.ts`
  - `slidesRenderer` users
  - `dataRoomSharing.ts`
  - `exportSource.ts`
  - `capitalizationReport.ts`
  - `resumeExtract.ts`
  - `knowledge/documentText.ts`

  The api ends up importing none of unpdf, pdf-lib, pptxgenjs or jszip.
- **Transport.** A Cloudflare service binding (`[[services]] binding = "DOCUMENTS"`): no public endpoint, no auth hop, and requests are free within the account. Payloads are binary bodies plus a JSON header (`x-document-request`), not base64.
- **Errors.** The domain errors keep their meaning across the wire, for example `WatermarkError` and `DocxSourceUnusableError`. They travel as `{code, message}` with a 4xx status, and the port rethrows the same error class.
- **Limits.** The existing caps (`MAX_XLSX_ROWS`/`MAX_XLSX_COLUMNS`, upload size) are enforced in the documents Worker and declared in the contract.

### WebContainer (`/launch`)
- `.builderforce/builderforce.json` gains a `documents` service (`runtime: workers`, `root: /documents`, readiness `/health`). `api` gets `dependsOn: ["documents"]`.
- **Runtime feature (builderforce-webcontainers):** the workers runtime reads `[[services]]` from the wrangler config and binds `env.<BINDING>` to a `Fetcher` that routes to the manifest service with that Worker name. Today service bindings are unset (`wranglerConfig.ts:4`). Real projects use them, so this is a general runtime capability rather than a one-off fix for this app.

### Deploy
`documents/wrangler.toml` defines a new Worker, `builderforce-documents`. The api's `wrangler.toml` binds to it. CI deploys documents before the api, so the binding target exists when the api goes live.

## Tests
- `packages/documents`: the existing `officeExport.test.ts`, `pdfWriter.test.ts` and `documentWatermark.test.ts` move with their code and run unchanged.
- `document-contract`: schema round-trip unit tests.
- api: port-contract tests with a fake binding, one per error code. Add a `regression:` test that the api bundle no longer imports unpdf, pdf-lib or pptxgenjs, via a static import scan.
- Runtime: a unit test for service-binding routing, plus a `regression:` test that `env.DOCUMENTS.fetch()` reaches the sibling service.
