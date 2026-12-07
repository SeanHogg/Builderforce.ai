---
title: "Stop paying frontier prices for calls that do not need them: the Builderforce Router API"
date: 2026-12-06
description: Most API calls do not need the most expensive model. Call builderforce/auto and the router picks one per request, then bills you the vendor's cost plus a small fee and a share of what it saved, capped at your baseline.
tags: [api, llm-routing, pricing, product]
author: Sean Hogg
---

# Stop paying frontier prices for calls that do not need them: the Builderforce Router API

Look at what your app actually sends to a language model on a normal day. A title to shorten. A support email to classify. A field to extract from a form. A paragraph to translate. Every one of those goes to the same frontier model, because that is the one name in the config file, and every one is billed at frontier prices.

Nobody decided that. It is what happens when choosing a model is a decision you make once, in advance, for all traffic.

## The router, as a public endpoint

Builderforce has routed model calls for a while: it reads the task, checks how much context it needs, remembers which models did well on similar work, and weighs price. Now you can call it from your own app, with the same `bfk_` key and any OpenAI client.

```bf-figure
{
  "kind": "flow",
  "title": "What happens to one request sent to builderforce/auto",
  "steps": [
    { "label": "Classify", "note": "A fast, rule-based read of the task and how much context it needs. No extra model call.", "hue": "idea" },
    { "label": "Choose", "note": "The cheapest model that has done well on this kind of work, with the free pool tried first when it fits.", "hue": "make" },
    { "label": "Answer", "note": "The routed model replies. Headers say which model it was and what it saved against your baseline.", "hue": "run" },
    { "label": "Settle", "note": "Your prepaid balance is debited the vendor's billed cost plus the fee lines, in one step with the usage record.", "hue": "measure", "tag": "capped at baseline" }
  ],
  "caption": "You name a baseline, the model you would have used anyway. The total never exceeds what that baseline would have cost, so routing can only save you money."
}
```

You can also skip the router. Name a model and turn on `strict`, and that exact model answers, billed at the vendor's cost plus the fees. Bring your own provider keys and the tokens cost nothing here at all.

## Pay as you go, with nothing hidden

There is no plan to buy. You prepay a balance in Billing, every call debits it at the moment it is recorded, and a call is refused when the balance runs out. Auto-reload exists, is off until you turn it on, and stops at a monthly ceiling you set.

```bf-figure
{
  "kind": "compare",
  "title": "Two ways to spend the same traffic",
  "columns": [
    { "title": "One model for everything", "hue": "muted", "items": ["The strongest model answers every request", "Short, easy calls cost as much as hard ones", "A bill you only understand at month end", "A leaked key can spend without limit"] },
    { "title": "The router, with a baseline", "hue": "make", "items": ["A fitting model answers each request", "Easy calls are routed to cheaper models, hard calls keep the strong one", "Every call shows its vendor cost, its fees and what it saved", "Each key has its own monthly budget and rate limit"] }
  ],
  "caption": "The current rates are on the pricing page, under the API tab, read from the same data that charges your balance."
}
```

Every charged call appears on your usage page with the model, the tokens, what the vendor billed and each fee line. The same figures arrive as response headers, so your own logs can carry them too.

## Where it sits in the method

Building an app is the expensive act, and running it is the long one. A product that calls a model on every user action turns its bill into a function of traffic, and the gap between what a call needs and what it is billed becomes a cost you carry forever. Routing closes that gap where it opens: per request, with the baseline as a ceiling and the savings visible.

It also keeps the loop honest. A budget and a rate limit on every key mean a bug or a leak is a bounded event, not a surprise.

---

**Related reading:** [Run the app your board just built](/blog/run-your-app-on-the-canvas) · [Bring the coding agent you already trust into the chat](/blog/bring-your-own-coding-agent)

[Read the API docs](/docs/llm-api/quickstart) and make your first call.
