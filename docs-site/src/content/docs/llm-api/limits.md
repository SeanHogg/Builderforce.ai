---
summary: "Per-key rate limit and monthly budget on the Builderforce API, and the 402 and 429 errors they return"
read_when:
  - Capping what one key can spend
  - Handling a 402 from the API
title: "Limits"
sidebar:
  order: 5
---

# Limits

## Per-key rate limit

Each key can carry its own **requests per minute**. Set it when you create or edit the key. Leave it empty to use
your plan's limit. A call over the limit gets `429` with a `Retry-After` header.

## Per-key monthly budget

Each key can carry a **monthly budget**. Once the key has spent that much in the calendar month, further calls
return `402` with code `api_key_budget_exceeded`. Other keys keep working. Leave the budget empty for no cap.

## Balance

The API balance is prepaid. Before a call, the platform holds what the call could cost at most. If the balance
cannot cover that hold, the call returns `402` with code `api_balance_exhausted` and a link to top up. Holds
expire after ten minutes, so a crashed request cannot lock your balance. `builderforce/auto` on the free pool does
not need a large hold.

| Status | Code | Meaning | What to do |
|---|---|---|---|
| 402 | `api_balance_exhausted` | The balance cannot cover the call | Top up, or enable auto-reload |
| 402 | `api_key_budget_exceeded` | This key reached its monthly budget | Raise the budget or use another key |
| 429 | rate limit | This key (or the workspace) is over its requests per minute | Back off and retry after `Retry-After` |

## What is charged on a failure

A vendor error, a platform error or a timeout before the first token charges nothing. A call that is wrong
because of the request itself (a 4xx) is charged the request fee only. A client that disconnects mid-stream is
charged for the tokens the vendor billed.
