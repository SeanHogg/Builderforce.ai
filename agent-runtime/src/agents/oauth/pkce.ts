import { createHash, randomBytes } from "node:crypto";

export type PkcePair = { verifier: string; challenge: string };

/** A fresh S256 PKCE pair: 32 random bytes in `encoding` as the verifier, and its challenge. */
export function generatePkce(encoding: "hex" | "base64url" = "hex"): PkcePair {
  const verifier = randomBytes(32).toString(encoding);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}
