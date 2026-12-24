import { AVATAR_WIDTHS } from '@builderforce/asset-limits';
import { API_ORIGIN } from './apiOrigin';

/** Only our upload endpoint accepts width hints. Preserve other providers' signed URLs. */
export function avatarSources(src: string, size: number): { src: string; srcSet?: string } {
  const path = src.startsWith(API_ORIGIN + '/') ? src.slice(API_ORIGIN.length) : src;
  if (!/^\/api\/freelancers\/[\w-]+\/avatar(?:\?v=\d+)?$/.test(path)) return { src };

  const width = AVATAR_WIDTHS.find(w => w >= size);
  if (!width) return { src };
  const base = src + (path.includes('?') ? '&w=' : '?w=');
  const retina = AVATAR_WIDTHS.find(w => w >= size * 2);
  return {
    src: base + width,
    ...(retina && retina !== width ? { srcSet: `${base}${retina} 2x` } : {}),
  };
}
