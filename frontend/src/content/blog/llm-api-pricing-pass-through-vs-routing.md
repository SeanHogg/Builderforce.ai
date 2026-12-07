---
title: LLM API Pricing Compared — Pass-Through Gateways Versus a Router With a Ceiling
date: 2026-12-06
description: OpenRouter, Requesty and the AI gateways forward your call to a model and add a fee. The Builderforce API can do that too, or it can choose the model for you and promise a ceiling: no more than your baseline. Here is how to tell the two apart, with prices read from a sourced table.
tags: [api, llm-routing, pricing, comparison]
author: Sean Hogg
---

# LLM API Pricing Compared — Pass-Through Gateways Versus a Router With a Ceiling

Two products can both be called an "LLM gateway" and behave in opposite ways. One forwards the model you named. The other decides which model should answer. They sit at different places on the bill, and comparing them on a single per-token number hides the difference.

## Two products wearing one name

A **pass-through gateway** gives you one key and one endpoint for many providers. You name the model, it forwards the call, and it earns its living with a fee: a markup, a charge on top-ups, a subscription, or a mix. It is convenient, it is close to a commodity, and the cost of your traffic is still decided by the model you hard-coded.

A **router** takes the decision away from the config file. It reads each request and picks the model, which means it can change what the traffic costs and not only how it is paid for.

```bf-figure
{
  "kind": "compare",
  "title": "Pass-through or routing",
  "columns": [
    { "title": "Pass-through gateway", "hue": "muted", "items": ["You choose the model, once, for all traffic", "The gateway forwards the call as named", "Revenue comes from a fee on top of the vendor's price", "Savings depend on you changing the model yourself"] },
    { "title": "Task router", "hue": "make", "items": ["The router chooses a model per request", "Easy calls go to cheaper models, hard calls keep the strong one", "Revenue comes from a fee plus a share of what it saved", "Savings are measured against a baseline you name"] }
  ],
  "caption": "Both can be right. The question is whether the decision about which model answers should be made once by you, or request by request."
}
```

## The Builderforce API does both

You call the Builderforce API with a `bfk_` key and any OpenAI client. The model name decides the product.

Name a vendor model and turn on `strict`, and it behaves as a pass-through: that exact model answers, billed at what the vendor billed plus the published fees. Call `builderforce/auto`, and the router picks the model per request, optionally against a baseline you name. Bring your own provider keys and the tokens cost nothing here at all.

Read [the router in full](/blog/builderforce-router-api) for how a request is classified and settled. This article is about how to compare it with the alternatives.

## The guarantee: never more than your baseline

The baseline is the model you would have used anyway. The router's charge is the routed model's billed cost, the fees, and a share of what it saved against that baseline, and the total is capped at what the baseline would have cost.

```bf-figure
{
  "kind": "flow",
  "title": "Why routing can only save you money",
  "steps": [
    { "label": "Name a baseline", "note": "The model you would have called without a router. Each key carries a default.", "hue": "idea" },
    { "label": "Route the request", "note": "A rule-based read of the task picks the cheapest model that has done well on similar work.", "hue": "make" },
    { "label": "Compare the cost", "note": "The call is priced against what the baseline would have billed for the same tokens.", "hue": "run" },
    { "label": "Cap the total", "note": "What you pay never exceeds the baseline's cost, and the saving is shown on every call.", "hue": "measure", "tag": "ceiling" }
  ],
  "caption": "A gateway fee is added to a price you do not control. A router's fee is taken from a saving, under a ceiling you set."
}
```

That is the property to test in any router you evaluate. Ask what the ceiling is, who sets the baseline, and whether the saving appears on each call so you can check it yourself.

## Price

Fees and markups vary by provider and change often, so this table is read from a data file where each figure carries its source and the date it was checked. Nothing in this article is typed in by hand.

```bf-price-table
{"arena":"gateway"}
```

Read the columns as a set. Compare the token markup, the top-up fee, the fee for bringing your own keys and any routing fee together, since a gateway that looks free on one can charge on another.

## Where it sits in the method

Building an app is the expensive act, and running it is the long one. A product that calls a model on every user action turns its bill into a function of traffic. In the loop from idea to measured result, the gateway is part of Run: it decides what each user action costs for as long as the product is live.

A pass-through keeps that cost where it is and adds a fee. A router with a baseline closes the gap between what a call needs and what it is billed, and shows the saving, which is what Measure needs to hand back to Idea. Read the [operating methodology](/blog/idea-to-real-the-operating-methodology) for the full arc.

---

**Related reading:** [Stop paying frontier prices for every call: the Builderforce Router API](/blog/builderforce-router-api) · [Idea to real: the operating methodology](/blog/idea-to-real-the-operating-methodology)

[Read the API docs](/docs/llm-api/quickstart) · [Open the comparison criteria](/compare) · [See current pricing](/pricing)
