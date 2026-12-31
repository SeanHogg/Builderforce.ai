'use client';

/**
 * The root layout's code-split surfaces. They are declared in a client module because the layout is a server component:
 * a chunk that failed can only be imported again by code that runs in the browser.
 */
import dynamic from 'next/dynamic';
import { bootSurface, optionalSurface } from './recoverableSurface';

/**
 * `bootWebPlatformPolicy` restores one stored object and adds one listener: not first-paint work, so it stays out of the
 * root closure. The layout's head script makes that safe. It holds platform-origin fetch until this chunk has run and set
 * `__bfPlatformPolicyBooted`, so while the chunk cannot be loaded every held request is still refused. That makes it no
 * extra: a stale build has to reload the page.
 */
export const PlatformPolicyBoot = bootSurface(() => dynamic(() => import('./PlatformPolicyBoot').then((m) => m.PlatformPolicyBoot)));

/** The recorder's gate (consent, entitlement, sensitive routes) is not first-paint work. */
export const ReplayLoader = optionalSurface(() => dynamic(() => import('./ReplayLoader').then((m) => m.ReplayLoader)));

/** The plan-limit wall opens only on a refusal; its store is module state, read when the chunk lands. */
export const PlanLimitWallHost = optionalSurface(() => dynamic(() => import('./PlanLimitWall').then((m) => m.PlanLimitWallHost)));
