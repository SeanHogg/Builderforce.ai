---
title: Pricing
description: Free, Pro, Teams and Managed AgentHost plans, AI credits, Auto, data caps and retention
---

# Builderforce Pricing

**TL;DR** — The orchestration platform is MIT-licensed and **free to self-host forever**. On the managed cloud, Free costs nothing, Pro is $15 a month and Teams is $12 per seat a month. **Auto is included on every plan.** AI credits are for premium models, images and video.

The live prices and limits are on the [pricing page](https://builderforce.ai/pricing). That page reads them from the same plan limits the API enforces, so if this page and that one ever disagree, the pricing page is right.

---

## Plans at a glance

| | **Free** | **Pro** | **Teams** |
|---|---|---|---|
| **Price** | $0 | $15 / month ($12 / month billed yearly, $144) | $12 / seat / month ($10 / seat / month billed yearly, $120), 3-seat minimum |
| **Auto models** | Included, rolling 5-hour limit | Included | Included |
| **AI credits** | None (buy a pack) | 500 / month | 450 / seat / month, pooled across the workspace |
| **Container minutes** | None | 500 / month | 300 / seat / month |
| **Data storage** | 50 MB | 1 GB | 1 GB per seat |
| **History retention** | 90 days | 365 days | 730 days |
| **Cloud agent runs** | 25 / month (no shell) | 2,000 / month | No monthly cap |
| **Approval workflows, fleet mesh, telemetry** | No | Yes | Yes |
| **Shared approval inbox, per-seat cost controls** | No | No | Yes |

Managed AgentHost is an add-on for Pro and Teams at **$39 / month** per hosted AgentHost. We run your BuilderForce Agents instance for you.

New accounts get a **14-day Pro trial** with no credit card required.

---

## AI credits

**1 credit is $0.01.** A run is charged the real cost of the model, image or video it used, plus our margin, rounded up to whole credits. Every run and chat turn shows what it cost, and image and video generation show an estimate before they start.

- **Pro** includes 500 credits a month. **Teams** includes 450 per seat, pooled across the workspace.
- **Free** includes no credits. Free runs on Auto.
- **Monthly credits do not roll over.** Unused monthly credits expire when the month ends.
- **Packs** are one-off purchases: $10 buys 1,000 credits, $20 buys 2,000, $50 buys 5,000 and $100 buys 10,000. A pack costs the same per credit at every size, with no bonus. Pack credits last 12 months.
- **Container minutes** past the plan allowance are charged in credits by the same rule.

### Auto

Auto is the default model route. It uses free model tiers and **spends no credits**, with a rolling 5-hour request limit. It is the whole AI allowance on Free, and it keeps working on a paid plan when your credits run out.

### Bring your own key

If you connect your own provider account (an API key, or a subscription connected through OAuth), the vendor bills you for those tokens, not us. On Free, each model call served through your own account costs **1 credit** to cover the platform it runs on. On Pro and Teams there is no fee, because the plan already pays for the platform.

### When credits run out

The paid model is blocked with a prompt to buy a pack or upgrade, and Auto keeps working. **There is never an automatic overage charge.** Workspace owners get an email at 80% and again at 100%.

---

## Data storage and history retention

Each plan has a data storage cap and a history retention window. Storage counts the history Builderforce keeps for you: chats, canvas sessions and their events, run logs and recordings.

- **At the cap, writes are blocked.** New messages and canvas events are refused with a prompt to upgrade, free space or buy more storage. **Reading and export keep working**, so you can always take your data with you.
- **Nothing is deleted at the cap.** History is removed only when it passes the retention window for your plan: 90 days on Free, 365 on Pro and 730 on Teams.
- Owners get an email at 80% and 100% of the cap.

---

## The Builderforce API

The Builderforce API is pay-as-you-go from a prepaid balance, separate from the plans above. See the API tab on the [pricing page](https://builderforce.ai/pricing) for its price card.

---

## Self-hosted deployments

**Builderforce is MIT-licensed.** You can run the full platform (portal, API, relay and database) on your own infrastructure at zero licensing cost.

Self-hosted users are responsible for:
- Cloudflare Workers account and compute costs
- Postgres database (Neon, Supabase, or self-managed)
- Any LLM API keys used by agents

The `Dockerfile` and `docker-compose.yml` in the repo support `dev`, `deploy`, and `migrate` profiles. See [Getting Started](/link/getting-started/) for full setup instructions.

---

## Upgrading and downgrading

```http
# Upgrade to Pro (requires billing details in the request body)
POST /api/tenants/:id/subscription/pro

# Downgrade to Free (effective end of current billing period)
POST /api/tenants/:id/subscription/free

# Check current plan and usage
GET /api/tenants/:id/subscription
```

Downgrades take effect at the **end of the current billing period**.

---

## FAQ

**Can I try Pro before paying?**
Yes. New accounts get a **14-day Pro trial** with no credit card required.

**What happens when I run out of credits?**
Paid models pause and Auto keeps working. Buy a pack or upgrade to use paid models again. You are never charged automatically.

**What happens when I reach the storage cap?**
Writes are blocked, reads and export keep working, and nothing is deleted until your retention window passes.

**Do I pay per Agent or per user?**
Pro and Teams are billed **per seat (user)**, not per Agent.

**Do I need SSO, a DPA or an SLA?**
Contact **sales@builderforce.ai** and we will scope it with you.

**Is my data private if I use the managed cloud?**
Yes. All data is tenant-isolated in Postgres. Builderforce staff cannot access your data without an explicit impersonation record in the audit log. See the [Privacy Policy](https://builderforce.ai/privacy) for full details.

**Can I switch between self-hosted and managed cloud?**
Yes. Export your data at any time via the API.

**Where can I ask questions?**
[Discord](https://discord.gg/qkhbAGHRBT) · **support@builderforce.ai** for billing issues.
