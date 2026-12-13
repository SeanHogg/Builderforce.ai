/** Kimi Code Plan wire ids; the separate Moonshot API uses a kimi- prefix. */
export const KIMI_CODE_PRO = 'k3.1-pro';
export const KIMI_CODE_PRO_HIGHSPEED = 'k3.1-pro-highspeed';
export const MOONSHOT_PRO = 'kimi-k3.1-pro';

export function currentKimiCodeModel(id: string): string {
  return id === 'k3' || id === 'k3-256k' ? KIMI_CODE_PRO : id;
}
