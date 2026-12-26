/**
 * Encodes `data` as an application/x-www-form-urlencoded body with percent-encoded spaces
 * (`%20`, where URLSearchParams would write `+`).
 */
export function toFormUrlEncoded(data: Record<string, string>): string {
  return Object.entries(data)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
}
