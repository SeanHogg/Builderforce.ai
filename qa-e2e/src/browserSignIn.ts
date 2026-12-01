import { chromium } from '@playwright/test';
import { WEB_TOKEN_KEY } from './storageState';

export async function browserSignIn(baseUrl: string): Promise<{ webToken: string; tenantId?: number }> {
  const origin = new URL(baseUrl).origin;
  const browser = await chromium.launch({ headless: false, channel: 'chromium' });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/login', origin).href);
    console.info('[qa-e2e] Complete sign-in in the Chromium window.');
    const deadline = Date.now() + 300_000;
    while (Date.now() < deadline && !page.isClosed()) {
      // The app navigates as soon as it stores the session. Read origin storage
      // from the context so navigation cannot invalidate a page JS handle.
      const state = await page.context().storageState();
      const entries = state.origins.find((item) => item.origin === origin)?.localStorage ?? [];
      const webToken = entries.find((item) => item.name === WEB_TOKEN_KEY)?.value;
      const tenant = JSON.parse(entries.find((item) => item.name === 'bf_tenant')?.value ?? 'null');
      if (webToken && tenant?.id) return { webToken, tenantId: Number(tenant.id) };
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error('Browser sign-in ended before a workspace session was available.');
  } finally {
    await browser.close();
  }
}
