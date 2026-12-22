/** Both social and advertising connectors expose the same action transport. */
export interface NetworkCallResult {
  ok: boolean;
  status: number;
  data: unknown;
  error?: string;
  /** Only the headers the caller explicitly requested. */
  headers?: Record<string, string>;
}

export type NetworkCall = (
  actionKey: string,
  input?: Record<string, unknown>,
  opts?: { captureHeaders?: readonly string[] },
) => Promise<NetworkCallResult>;

export function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status < 600);
}

export function networkRequest(Issue: new (message: string, status: number, retryable: boolean) => Error) {
  return async (call: NetworkCall, actionKey: string, input: Record<string, unknown> = {}, opts?: { captureHeaders?: readonly string[] }) => {
    const result = await call(actionKey, input, opts);
    if (!result.ok) {
      throw new Issue(result.error?.slice(0, 400) || `The network returned ${result.status}`, result.status || 502, isRetryableStatus(result.status));
    }
    return result;
  };
}
