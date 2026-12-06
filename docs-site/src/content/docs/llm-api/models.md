---
summary: "Call a model by name, or call builderforce/auto and let the router pick; strict and baseline request fields"
read_when:
  - Choosing between a fixed model and the router
  - Setting a baseline for savings
  - Forcing an exact model
title: "Models and the router"
sidebar:
  order: 3
---

# Models and the router

List what your key can reach with `GET /v1/models`, or the richer `GET /v1/catalog`. Both include
`builderforce/auto`.

## `builderforce/auto`

Send `model: "builderforce/auto"` and the router chooses the model for each request. It looks at the kind of task,
how much context the request needs, which models have done well on similar work, and price.

You pay the routed model's billed cost plus the fees on the [pricing](/docs/llm-api/pricing) page, plus a share
of what routing saved against your **baseline**. The total never exceeds what the baseline model would have cost
(plus the request fee), so routing can only save money.

## `baseline`

The baseline is the model you would have called without the router.

```json
{
  "model": "builderforce/auto",
  "baseline": "anthropic/claude-sonnet-4.5",
  "messages": [{ "role": "user", "content": "..." }]
}
```

When `baseline` is omitted, the key's default baseline applies, and when that is unset, the platform default.
Savings are measured on the real input tokens and the routed output tokens.

## `strict`

Name a model and add `strict: true` to call exactly that model with no routing:

```json
{ "model": "openai/gpt-5", "strict": true, "messages": [{ "role": "user", "content": "..." }] }
```

Without `strict`, a model name is a hint the router may override. This is pass-through pricing: the vendor's
billed cost plus the fees.

## Your own provider keys

Models served through your connected provider accounts are billed by that provider. Whether we charge a
per-request fee depends on your plan; see [Pricing](/docs/llm-api/pricing).
