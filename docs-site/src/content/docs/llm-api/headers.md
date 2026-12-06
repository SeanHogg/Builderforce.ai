---
summary: "The x-builderforce-* response headers: routed model, baseline cost and amount saved"
read_when:
  - Showing users which model answered
  - Reconciling a call against the usage page
title: "Response headers"
sidebar:
  order: 6
---

# Response headers

Calls to `builderforce/auto` return these headers, so your app can log what routing did without a second request.

| Header | Meaning |
|---|---|
| `x-builderforce-routed-model` | The model that answered, as `<vendor>/<model>` |
| `x-builderforce-baseline-cost` | What the baseline model would have cost for this call |
| `x-builderforce-saved` | What routing saved against the baseline |

Amounts are in USD. For a streamed response the headers arrive with the response head; the final figures settle
when the stream closes and appear on the usage page.

The same values, with each fee line and the wallet it was debited from, are listed per call on the usage page.
Read them with any client that exposes response headers:

```ts
const raw = await client.chat.completions.create({ model: 'builderforce/auto', messages }).asResponse();
const routed = raw.headers.get('x-builderforce-routed-model');
```
