# @seanhogg/builderforce-embedded

Re-embed BuilderForce surfaces — Product Management, Agile, and Governance — into any React host (e.g. BurnRateOS) with **one** component.

```bash
npm install @seanhogg/builderforce-embedded
```

`react` and `react-dom` (`>=18`) are peer dependencies.

## Where this fits
Part of BuilderForce's **Idea → Make → Run → Measure → Reach** method ([definitions](../../docs/specs/README.md)). This package serves **Reach**: embeds BuilderForce surfaces in a host product so the work reaches the people who use that product.

```tsx
import { BuilderForceEmbed } from '@seanhogg/builderforce-embedded';

// A BurnRateOS thin-shell page:
export default function KanbanPage() {
  return <BuilderForceEmbed view="kanban" token={ssoToken} />;
}
```

One DRY rail — hosts never build per-view embeds. The component:

- mounts a **sandboxed iframe** at `<origin of baseUrl>/embed/<view>`;
- hands the **SSO/tenant JWT to the frame over `postMessage`** after a `ready` handshake — the token is **never** put in the iframe URL;
- **auto-resizes** the iframe to the embedded content height;
- **syncs deep links** both ways (`onNavigate` out, `path` in);
- shows a loading state and surfaces frame errors via `onError`.

## Props

| Prop | Type | Notes |
|---|---|---|
| `view` | `EmbedView` | One of `EMBED_VIEWS` (e.g. `kanban`, `ideas`, `soc2`). |
| `token` | `string \| () => string \| Promise<string>` | The SSO/tenant JWT, or a (refreshable) getter. Resolved on the frame's `ready`, sent over `postMessage`. |
| `baseUrl` | `string` | BuilderForce embed origin. Default `https://app.builderforce.ai`. Only the origin is used: a path is dropped, and an invalid URL falls back to the default. |
| `accountId` / `companyId` | `string` | Federated segment coordinates for a `segmented` tenant. |
| `path` | `string` | Initial deep-link within the view; later changes are pushed to the frame. |
| `theme` | `'light' \| 'dark'` | Passed to the frame. |
| `onNavigate(path)` | fn | Frame navigated — mirror into the host URL. |
| `onError(message)` / `onReady()` | fn | Lifecycle callbacks. |
| `className` / `style` / `minHeight` | — | Styling. |

## Available views

`EMBED_VIEWS` is the single source of truth, scoped to the BurnRateOS→BuilderForce extraction inventory (Product Management, Agile Survival, and Governance & Security **posture only**). Each view has an `available` flag (`true` = resurfaces a real component today; `false` = registered but scaffolded); all views are currently `available: true`. `capabilityForView()` maps a view to the capability a host enables (`product` | `agile` | `security`; governance ⇒ security).

- **Product:** `ideas`, `prd`, `backlog`, `mvp`, `validation`, `roadmap`, `release-planning`, `changelog`, `feature-flags`, `feature-roi`, `business-value`, `dependency-graph`, `rice-matrix`, `roi-dashboard`
- **Agile:** `kanban`, `poker`, `retros`, `sprints`, `velocity`, `capacity`, `cost`, `feature-scoring`, `workforce`
- **Governance & Security:** `soc2`, `vendors`, `incidents`, `data-inventory`, `dpa`, `training`, `compliance-calendar`, `access-reviews`, `vuln-scans`, `dsr`, `suppression`

BuilderForce provides the full security toolset EXCEPT identity — only RBAC + centralized authentication (sessions, MFA/account-security, approval workflows, identity/login audit) stay in the host. Functional surfaces, not 1-1 page ports — e.g. action items and calendars are served by the tasks surface, not separate views.

## The frame side

The embedded BuilderForce app implements the other half of the protocol exported here (`isFrameToHostMessage`, `BFEMBED_SOURCE`, `handleFrameMessage`) at `/embed/<view>` — it announces `ready`, receives `auth`, reports `resize`, emits `navigate`, and sends `error` with a `message` that reaches `onError`. Importing the protocol from this package keeps both ends from drifting.

## Security

- Token is delivered by `postMessage` to the iframe's origin only — never in the URL, query, or referrer.
- Inbound frame→host messages are accepted only from the configured embed origin and only when they match the protocol shape.
- The iframe is `sandbox`ed (`allow-scripts allow-forms allow-popups allow-same-origin allow-downloads`) with `strict-origin-when-cross-origin` referrer policy.

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.
