/** Display limits of an assistant identity, shared by the gateway and the control UI. */
export const MAX_ASSISTANT_NAME = 50;
export const MAX_ASSISTANT_AVATAR = 200;

/** Trimmed value cut to `maxLength`; undefined when missing or blank. */
export function coerceIdentityValue(
  value: string | undefined,
  maxLength: number,
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  return value.trim().slice(0, maxLength) || undefined;
}
