/**
 * Why somebody does not hold the page's one runtime (`previewRuntime.ts`). Their messages are for developers: a surface words
 * them by the decline `startDecline` gives.
 */

/** Taking the runtime would end work somebody waits for, and nobody agreed to that. */
export class RuntimeInUse extends Error {
  constructor() {
    super('The browser runtime is in use by a running agent.');
    this.name = 'RuntimeInUse';
  }
}

/** Another run took the runtime before this one was up. Nothing went wrong in the app. */
export class RuntimeTaken extends Error {
  constructor() {
    super('Another run took the browser runtime.');
    this.name = 'RuntimeTaken';
  }
}
