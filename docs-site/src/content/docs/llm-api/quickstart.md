---
summary: "Make your first Builderforce API call: create a key, add balance, call builderforce/auto"
read_when:
  - Calling the Builderforce API for the first time
  - Pointing an OpenAI SDK at Builderforce
title: "Quickstart"
sidebar:
  order: 1
---

# Quickstart

1. **Create a key.** In Builderforce, open Settings, then API keys, and create a key. It starts with `bfk_` and is
   shown once. See [Authentication](/docs/llm-api/authentication).
2. **Add balance.** Open Billing and top up the API balance. Free models work without paid tokens, but every call
   still draws the per-request fee from the balance. See [Pricing](/docs/llm-api/pricing).
3. **Call the router.**

```bash
curl https://api.builderforce.ai/llm/v1/chat/completions \
  -H "Authorization: Bearer $BUILDERFORCE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "builderforce/auto",
    "messages": [{ "role": "user", "content": "Summarise this changelog in two lines." }]
  }'
```

With an OpenAI SDK, change only the base URL and the key:

```ts
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'https://api.builderforce.ai/llm/v1',
  apiKey: process.env.BUILDERFORCE_API_KEY,
});

const reply = await client.chat.completions.create({
  model: 'builderforce/auto',
  messages: [{ role: 'user', content: 'Summarise this changelog in two lines.' }],
});
```

The response carries `x-builderforce-routed-model`, `x-builderforce-baseline-cost` and `x-builderforce-saved`, so
you can see which model answered and what routing saved. See [Response headers](/docs/llm-api/headers).

Other endpoints on the same base URL: `/v1/messages`, `/v1/responses`, `/v1/embeddings`, `/v1/models` and
`/v1/catalog`.
