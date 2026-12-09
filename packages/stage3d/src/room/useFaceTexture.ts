import { useEffect, useState } from 'react';
import { SRGBColorSpace, TextureLoader, type Texture } from 'three';

/**
 * A person's profile picture as a texture for their figure's face — or null.
 *
 * ── WHY NOT drei's `useTexture` ──────────────────────────────────────────────
 * `useTexture` suspends while loading and THROWS when the load fails, and a
 * profile picture is an external URL we do not control: a Google or GitHub link
 * that expired, or a host that does not send CORS headers (WebGL may only sample
 * a cross-origin image the host allowed). One bad picture would take the whole
 * room down with it. Here a failed load is simply no texture, and the figure
 * keeps the plain face it always had — the name plate still shows the picture,
 * because an `<img>` needs no CORS.
 */
export function useFaceTexture(url: string | null | undefined): Texture | null {
  // The state remembers which URL its texture is for, so a stale picture is
  // unrepresentable and nothing is cleared synchronously from inside the effect
  // (the same shape as `useImageTexture`).
  const [loaded, setLoaded] = useState<{ url: string; texture: Texture } | null>(null);

  useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;
    let owned: Texture | null = null;
    const loader = new TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (next) => {
        next.colorSpace = SRGBColorSpace;
        owned = next;
        if (cancelled) next.dispose();
        else setLoaded({ url, texture: next });
      },
      undefined,
      () => { if (!cancelled) setLoaded(null); },
    );
    return () => {
      cancelled = true;
      // The texture is disposed below, so the state must stop holding it: coming back to the
      // same URL (A → none → A) would otherwise return a disposed texture until the reload lands.
      const gone = owned;
      gone?.dispose();
      setLoaded((prev) => (gone && prev?.texture === gone ? null : prev));
    };
  }, [url]);

  return url && loaded && loaded.url === url ? loaded.texture : null;
}
