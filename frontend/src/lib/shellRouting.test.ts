import { describe, it, expect } from 'vitest';
import { classifyGuestBrainstormEntry, classifyShell, isFramedEmbed, isGuestPreviewRoute, isLocalFirstAppRoute, rendersAppShell } from './shellRouting';

describe('classifyGuestBrainstormEntry', () => {
  it('does not mount the legacy redirect before the browser resolves ?room=', () => {
    expect(classifyGuestBrainstormEntry(undefined)).toBe('resolving');
    expect(classifyGuestBrainstormEntry('dzqnn3qc9h23')).toBe('room');
    expect(classifyGuestBrainstormEntry(null)).toBe('legacy');
  });
});

describe('classifyShell — app-shell deny-list model [1557]', () => {
  it('renders full-screen routes with no chrome', () => {
    expect(classifyShell('/embed/kanban')).toBe('none');
    // The durable-project Studio IDE draws its own bar; the Studio HOME does not.
    expect(classifyShell('/studio/project/1')).toBe('none');
    expect(classifyShell('/auth/callback')).toBe('none');
  });

  it('renders auth screens footer-only', () => {
    expect(classifyShell('/login')).toBe('footer');
    expect(classifyShell('/register')).toBe('footer');
  });

  it('mounts /activate itself instead of the marketing teaser', () => {
    // Regression: /activate used to fall through to the app shell, so a signed-out
    // visitor following the VS Code device link (/activate?code=XXXX-XXXX) saw the
    // generic "This is part of Builderforce.ai" gate — the page never mounted, so
    // its own sign-in redirect never fired and the device flow dead-ended.
    expect(classifyShell('/activate')).toBe('footer');
  });

  it('renders marketing/public routes in the public shell', () => {
    expect(classifyShell('/')).toBe('public');
    expect(classifyShell('/about')).toBe('public');
    expect(classifyShell('/product')).toBe('public');
    expect(classifyShell('/blog')).toBe('public');
    expect(classifyShell('/blog/some-post')).toBe('public');
    expect(classifyShell('/tutorials')).toBe('public');
    expect(classifyShell('/pricing')).toBe('public');
    expect(classifyShell('/crm/phone')).toBe('public');
    expect(classifyShell('/compare')).toBe('public'); // added so the inversion doesn't give marketing the app shell
    expect(classifyShell('/marketplace')).toBe('public');
    // Dedicated Evermind marketing page (app/evermind/page.tsx) must render its
    // own rich content for logged-out visitors, not the RouteMarketing teaser.
    expect(classifyShell('/evermind')).toBe('public');
    expect(classifyShell('/agents/overview')).toBe('public');
    // Programmatic-SEO integrations surface must render its real content for
    // logged-out visitors + crawlers (robots-Allowed + in sitemap), not a teaser.
    expect(classifyShell('/integrations')).toBe('public');
    expect(classifyShell('/integrations/github')).toBe('public');
    // Media kit (downloadable sales deck) must be reachable logged-out.
    expect(classifyShell('/media')).toBe('public');
    expect(classifyShell('/media/abc')).toBe('app');
    // Sales-associate enrollment is a public marketing surface, not an app gate.
    expect(classifyShell('/sell-builderforce')).toBe('public');
    // Guided demo deck (the 5-scenario walkthrough) is a public marketing route.
    expect(classifyShell('/demo')).toBe('public');
    // The open-source index and every package page under it.
    expect(classifyShell('/open-source')).toBe('public');
    expect(classifyShell('/open-source/builderforce-webcontainers')).toBe('public');
  });

  it('does not treat a prefix collision as public', () => {
    expect(classifyShell('/modelsomething')).toBe('app');
  });

  it('does not mistake the Embedded destination for the framed embed surface', () => {
    // `/embedded` starts with `/embed`, and every prefix list here used a bare
    // `startsWith` — so the Embedded Capabilities page was classified as a
    // cross-origin iframe: no chrome, the lean provider tree, and invisible to
    // crawlers. Prefixes compare segments now.
    expect(isFramedEmbed('/embed/kanban')).toBe(true);
    expect(isFramedEmbed('/embed')).toBe(true);
    expect(isFramedEmbed('/embedded')).toBe(false);
    // It is a reference surface (PRD 21 §11.4.5): a real public page signed out,
    // a panel over the board signed in.
    expect(classifyShell('/embedded')).toBe('public');
    expect(rendersAppShell('/embedded', true)).toBe(true);
  });

  it('opens the catalog DETAIL pages publicly while the index pages stay teasers', () => {
    // The per-entity SEO split. `/skills/` and `/personas/` are listed WITH a
    // trailing slash, which `underPrefix` reads as "under this route, not this
    // route" — so one string expresses both halves and neither can drift from
    // the other. The index pages keep their marketing teaser (and their single
    // sitemap row); every entity page renders for real, which is what makes
    // `generateMetadata` and per-entity JSON-LD reachable by a crawler.
    expect(classifyShell('/skills')).toBe('app');
    expect(classifyShell('/personas')).toBe('app');
    expect(classifyShell('/skills/github')).toBe('public');
    expect(classifyShell('/personas/code-reviewer')).toBe('public');
    // A prefix collision must not be swept in with them.
    expect(classifyShell('/skillsomething')).toBe('app');
    // The other two detail routes ride prefixes that were already public.
    expect(classifyShell('/prompts/code-review')).toBe('public');
    expect(classifyShell('/marketplace/agent/abc123')).toBe('public');
  });

  it('mounts the token-credential surfaces for the recipient who holds the token', () => {
    // Each of these pages documents itself as "unauthenticated by construction —
    // the token IS the credential", and each was nonetheless classified `app`, so
    // its ONLY audience got the marketing teaser and the page never mounted.
    expect(classifyShell('/sign/abc123')).toBe('none');
    expect(classifyShell('/invoice/INV-2026-001')).toBe('none');
    expect(classifyShell('/resume/abc123')).toBe('none');
    expect(classifyShell('/data-rooms/shared/abc123')).toBe('none');
    expect(classifyShell('/legal-documents/shared/abc123')).toBe('none');
    expect(classifyShell('/references/shared/abc123')).toBe('none');
    // …while the CONSOLE the requester uses stays an ordinary app route. The
    // trailing-slash prefix is what keeps those two apart.
    expect(classifyShell('/references')).toBe('app');
  });

  it('mounts the LMS launch surfaces, which run without our cookie by design', () => {
    // `/lti/deep-link` is authenticated by the signed envelope in the URL inside
    // the LMS iframe; `/lti/launch` is the page a DECLINED launch lands on, so a
    // session is the one thing its reader is guaranteed not to have.
    expect(classifyShell('/lti/launch')).toBe('none');
    expect(classifyShell('/lti/deep-link')).toBe('none');
  });

  it('serves the salary guides publicly, as the sitemap already promised', () => {
    // The largest programmatic-SEO surface in `sitemap.ts` — every role plus
    // every role x city leaf. All of them served the RouteMarketing teaser, so
    // hundreds of submitted URLs were byte-identical duplicate content.
    expect(classifyShell('/salary')).toBe('public');
    expect(classifyShell('/salary/ai-engineer')).toBe('public');
    expect(classifyShell('/salary/ai-engineer/london')).toBe('public');
    // A prefix collision must not be swept in with them.
    expect(classifyShell('/salaryreview')).toBe('app');
  });

  it('renders known authenticated routes in the app shell', () => {
    expect(classifyShell('/dashboard')).toBe('app');
    expect(classifyShell('/projects')).toBe('app');
    expect(classifyShell('/projects/123')).toBe('app');
    expect(classifyShell('/tasks')).toBe('app');
    expect(classifyShell('/settings')).toBe('app');
    expect(classifyShell('/admin')).toBe('app');
  });

  it('DEFAULTS an unlisted authed route to the app shell (the fix)', () => {
    // /ceremonies was getting the wrong (public) chrome under the old allow-list;
    // and any NEW authed page now gets correct app chrome without being listed.
    expect(classifyShell('/ceremonies')).toBe('app');
    expect(classifyShell('/some-future-feature')).toBe('app');
  });
});

/**
 * "The canvas is the product" (PRD 21 §0) is only true if it is the SAME product
 * for both visitors. An anonymous board used to render inside `MarketingShell`:
 * the top-of-funnel nav where the session list, the stage and the team belong. So
 * a person invited to try the thing they were being sold saw a different thing.
 */
describe('rendersAppShell — the Studio home', () => {
  it('regression: /studio is the app shell when signed in, and stays the public header for a guest', () => {
    expect(rendersAppShell('/studio', true)).toBe(true);
    expect(rendersAppShell('/studio', false)).toBe(false);
    expect(classifyShell('/studio')).toBe('public');
  });
});

describe('rendersAppShell — one shell, signed in or not', () => {
  it('gives an anonymous canvas the operator shell, not marketing chrome', () => {
    expect(rendersAppShell('/create/local-abc123', false)).toBe(true);
    expect(rendersAppShell('/create/local-abc123?share=1'.split('?')[0], false)).toBe(true);
  });

  it('shows a guest the canvas library that holds their own drafts', () => {
    // It used to redirect to /login, making the library the ONE place a guest's
    // own boards were guaranteed not to be visible.
    expect(rendersAppShell('/create', false)).toBe(true);
  });

  it('mounts the prompt-led entry point so `?prompt=` is not thrown away', () => {
    // Regression: /create/new is the ONE prompt-led entry point — it creates the
    // local session from `?prompt=` and replaces the URL. Teasing it meant the
    // page never mounted, the session was never created, and the prompt was lost.
    // Every prompt-carrying CTA lands here (tutorials, blog courses, model
    // comparison, /brainstorm), and the teaser's own primary button points back
    // at /create/new — so a signed-out visitor looped on the teaser.
    expect(rendersAppShell('/create/new', false)).toBe(true);
    expect(rendersAppShell('/create/new', true)).toBe(true);
  });

  it('mounts the invitation page for the signed-out recipient it was written for', () => {
    // It renders its own "sign in with the invited email" branch, so as a plain
    // app route the teaser mounted in its place and the invite dead-ended.
    expect(rendersAppShell(`/create/invitations/${'a'.repeat(64)}`, false)).toBe(true);
  });

  it('gives a signed-out visitor the real surface on every previewable route', () => {
    // The inversion. These used to be `false` — the teaser replaced the page, so
    // ninety-nine routes traded the product for a poster. A visitor who cannot
    // see the product cannot judge whether it is worth an account.
    expect(rendersAppShell('/dashboard', false)).toBe(true);
    expect(rendersAppShell('/insights', false)).toBe(true);
    expect(rendersAppShell('/insights/devex', false)).toBe(true);
    expect(rendersAppShell('/projects/12', false)).toBe(true);
    expect(rendersAppShell('/seat/finance', false)).toBe(true);
    // A durable (server-persisted) canvas is somebody's workspace — but the
    // SHELL still mounts, because the page itself is what reports that the
    // session is not readable. Substituting the whole surface for marketing is
    // the behaviour being removed.
    expect(rendersAppShell('/create/sess_9f2a', false)).toBe(true);
  });

  it('keeps the teaser on operator surfaces, which have no sample version', () => {
    // Your sessions, your invoices, platform administration. There is no honest
    // preview of these, so the teaser is the correct answer and stays.
    expect(rendersAppShell('/admin', false)).toBe(false);
    expect(rendersAppShell('/admin/llm-traces', false)).toBe(false);
    expect(rendersAppShell('/settings/members', false)).toBe(false);
    expect(rendersAppShell('/billing/payouts', false)).toBe(false);
    expect(rendersAppShell('/security', false)).toBe(false);
    expect(rendersAppShell('/tenants', false)).toBe(false);
    expect(rendersAppShell('/logs', false)).toBe(false);
    expect(rendersAppShell('/monitoring', false)).toBe(false);
    expect(rendersAppShell('/debug', false)).toBe(false);
    expect(rendersAppShell('/agent-worker', false)).toBe(false);
    // …and a developer portal and a migration wizard are capabilities being
    // sold, not operator tooling, so they preview like anything else.
    expect(rendersAppShell('/developers', false)).toBe(true);
    expect(rendersAppShell('/import', false)).toBe(true);
  });

  it('separates "renders the same either way" from "previewable"', () => {
    // Only the local-first canvas skips the one-frame wait for the session; a
    // preview surface must not paint sample data in front of a signed-in person.
    expect(isLocalFirstAppRoute('/create/local-abc123')).toBe(true);
    expect(isLocalFirstAppRoute('/insights')).toBe(false);
    expect(isGuestPreviewRoute('/insights')).toBe(true);
    expect(isGuestPreviewRoute('/settings')).toBe(false);
    // Never off an app route: a public page is not a "preview", it is public.
    expect(isGuestPreviewRoute('/pricing')).toBe(false);
    expect(isGuestPreviewRoute('/sign/abc')).toBe(false);
  });

  it('gives a signed-in visitor the shell on every app route, and never off one', () => {
    expect(rendersAppShell('/dashboard', true)).toBe(true);
    expect(rendersAppShell('/create/local-abc123', true)).toBe(true);
    expect(rendersAppShell('/pricing', true)).toBe(false);
    expect(rendersAppShell('/login', true)).toBe(false);
    expect(rendersAppShell('/embed/kanban', true)).toBe(false);
  });
});

describe('classifyShell — Studio home, Studio lens sessions, Studio IDE', () => {
  it('gives the Studio home the site header, exactly — not everything under it', () => {
    expect(classifyShell('/studio')).toBe('public');
    expect(classifyShell('/studio/project/1')).toBe('none');
    expect(classifyShell('/studio/local-x')).toBe('app');
    expect(classifyShell('/studio/2f1c0b7e-0000-4000-8000-000000000000')).toBe('app');
  });

  it('mounts a guest Studio session like a guest canvas — local-first, no account', () => {
    expect(isLocalFirstAppRoute('/studio/local-x')).toBe(true);
    expect(rendersAppShell('/studio/local-x', false)).toBe(true);
    expect(isLocalFirstAppRoute('/studio')).toBe(false);
  });
});
