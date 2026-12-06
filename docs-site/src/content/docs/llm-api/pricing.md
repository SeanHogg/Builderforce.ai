---
summary: "How a Builderforce API call is priced: pass-through, router, bring your own keys, free models, volume tiers, top-ups"
read_when:
  - Estimating what the API will cost
  - Understanding the fee lines on a charged call
title: "Pricing"
sidebar:
  order: 4
---

# Pricing

The live price card is on the [pricing page](/pricing), under the **API** tab. It is generated from the same data
that charges your balance, so it is always current. This page explains the shape; it does not repeat the numbers.

## What a call costs

| Product | You pay |
|---|---|
| **Pass-through** (`strict: true`) | the vendor's billed cost, plus the gateway fee, plus the per-request fee |
| **Router** (`builderforce/auto`) | the routed model's billed cost, the same fees, plus a share of the savings against your baseline, capped so the total never exceeds the baseline |
| **Your own provider keys** | no token cost from us. The per-request fee applies on the Free plan only. The router's savings share still applies to `builderforce/auto` |
| **Free models** | no token cost, plus the per-request fee, rate limited per key |

The per-request fee falls automatically as your monthly volume grows, and each tier keeps a floor tied to the
call's vendor cost.

## A worked example

You send a request with `baseline` set to a frontier model. Run on the baseline it would have cost 1.00 in some
unit. The router answers with a model that costs 0.20. Routing saved 0.80, and you pay 0.20 plus the fees plus a
share of that 0.80, which is far below 1.00. The unit is arbitrary; the shape is the point.

## Funding

The API balance is prepaid. Top up in Billing; the minimum is shown there. Auto-reload is opt-in and has a monthly
ceiling you set. At zero balance the API returns `402 api_balance_exhausted`; see [Limits](/docs/llm-api/limits).

Each charged call appears on the usage page with the model, tokens, the vendor's billed cost, and each fee line.
A monthly statement shows opening balance, top-ups, debits by reason and closing balance.

In-app AI credits are a separate wallet and do not pay for API calls.
