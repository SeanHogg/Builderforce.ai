// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { qaCapture } from './telemetry';

const calls = vi.hoisted(() => ({ send: vi.fn(), headers: vi.fn() }));
vi.mock('../apiClient', () => ({ apiRequestStream: calls.send, getAuthHeaders: calls.headers }));

afterEach(() => {
  qaCapture.stop();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('never carries a guest pageview into an authenticated batch', async () => {
  vi.stubEnv('NEXT_PUBLIC_QA_CAPTURE', '1');
  calls.headers.mockReturnValue({});
  qaCapture.start();
  qaCapture.pageview('/guest');
  calls.headers.mockReturnValue({ Authorization: 'Bearer test' });
  calls.send.mockResolvedValue(new Response());
  qaCapture.start();
  qaCapture.pageview('/workspace');
  window.dispatchEvent(new Event('pagehide'));
  await vi.waitFor(() => expect(calls.send).toHaveBeenCalledOnce());
  const batch = JSON.parse(calls.send.mock.calls[0]![1].body);
  expect(batch.events).toEqual([expect.objectContaining({ route: '/workspace' })]);
});
