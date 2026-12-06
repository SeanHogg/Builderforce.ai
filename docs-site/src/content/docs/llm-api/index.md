---
summary: "The Builderforce API: an OpenAI-compatible endpoint with a model router, pay as you go from a prepaid balance"
read_when:
  - Deciding whether to call Builderforce from your own app
  - Looking for the list of API pages
title: "Builderforce API"
sidebar:
  order: 0
---

# Builderforce API

The Builderforce API is an OpenAI-compatible endpoint at `https://api.builderforce.ai/llm/v1`. Point any
OpenAI client at it with a `bfk_*` key and you can call models by name, or call `builderforce/auto` and let the
router pick the model for each request.

You pay as you go from a prepaid balance. No plan is required, and the Free plan can use it.

| Page | What it covers |
|---|---|
| [Quickstart](/docs/llm-api/quickstart) | Your first call in a minute |
| [Authentication](/docs/llm-api/authentication) | `bfk_*` keys, creating and revoking them |
| [Models and the router](/docs/llm-api/models) | `builderforce/auto`, `strict` and `baseline` |
| [Pricing](/docs/llm-api/pricing) | How a call is priced, and where to see the live numbers |
| [Limits](/docs/llm-api/limits) | Per-key rate limit and budget, and the 402 errors |
| [Response headers](/docs/llm-api/headers) | What the router tells you about each call |
