/**
 * Passkey endpoints — enrolment (authenticated) and sign-in (not).
 *
 * Two routers rather than one, because the halves have opposite auth
 * requirements: enrolment is `webAuthMiddleware`-gated, because you add a key to
 * an account you are already signed in to and that is what makes the enrolment
 * trustworthy; sign-in cannot be gated, because signing in is what it does.
 * Mounting them together would mean a per-route exemption inside an otherwise
 * uniformly-gated file.
 *
 * Every decision — what a challenge means, whether an assertion stands up, what
 * the resulting session claims — lives in `application/auth/PasskeyService.ts`.
 * This file translates HTTP to that service and back, and reads no table.
 */

import { Hono, type Context } from 'hono';
import { getClientIp as clientIp, getUserAgent as userAgent } from '../middleware/requestClaims';
import { resolveAppBaseUrl, type HonoEnv } from '../../env';
import { webAuthMiddleware } from '../middleware/webAuthMiddleware';
import {
  beginPasskeyAuthentication,
  beginPasskeyRegistrationForUser,
  deletePasskey,
  finishPasskeyRegistration,
  listPasskeys,
  relyingPartyFor,
  renamePasskey,
  signInWithPasskey,
} from '../../application/auth/PasskeyService';
import type { Db } from '../../infrastructure/database/connection';
import { parseBody, parseOptionalBody, z, zOptionalString } from './requestBody';

/**
 * WebAuthn credential JSON is handed to the verifier whole, so both levels stay
 * loose — `type`, `authenticatorAttachment`, `clientExtensionResults` and whatever a
 * browser adds next pass through. Only the fields the verifier decodes are typed,
 * and they are exactly what every browser's credential serialises.
 */
const RegistrationBody = z.looseObject({
  id: z.string(),
  rawId: z.string(),
  response: z.looseObject({
    clientDataJSON: z.string(),
    attestationObject: z.string(),
    transports: z.array(z.string()).optional(),
  }),
  // The service trims it and falls back to 'Passkey' when blank — the same
  // reading `zOptionalString` gives.
  name: zOptionalString,
});

const AuthenticationBody = z.looseObject({
  id: z.string(),
  rawId: z.string(),
  response: z.looseObject({
    clientDataJSON: z.string(),
    authenticatorData: z.string(),
    signature: z.string(),
    userHandle: z.string().nullish(),
  }),
  sessionName: z.string().nullish(),
});

const RenameBody = z.object({ name: z.string().nullish() });

const LoginOptionsBody = z.object({ email: z.string().nullish() });

/** The relying party is derived from the app's own base URL, never from the request. */
const relyingParty = (c: Context<HonoEnv>) => relyingPartyFor(resolveAppBaseUrl(c.env));

/** Enrolment and management. Requires an existing session. */
export function createPasskeyRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', webAuthMiddleware);

  // GET /api/auth/passkeys
  router.get('/', async (c) => c.json({
    passkeys: await listPasskeys(db, c.get('userId') as string),
  }));

  // POST /api/auth/passkeys/register/options
  router.post('/register/options', async (c) => c.json({
    options: await beginPasskeyRegistrationForUser(
      db,
      relyingParty(c),
      c.get('userId') as string,
      { ipAddress: clientIp(c) },
    ),
  }));

  // POST /api/auth/passkeys/register
  router.post('/register', async (c) => c.json({
    passkey: await finishPasskeyRegistration(
      db,
      relyingParty(c),
      c.get('userId') as string,
      await parseBody(c, RegistrationBody),
    ),
  }));

  // PATCH /api/auth/passkeys/:id
  router.patch('/:id', async (c) => {
    const body = await parseBody(c, RenameBody);
    return c.json({
      passkey: await renamePasskey(db, c.get('userId') as string, Number(c.req.param('id')), body.name ?? ''),
    });
  });

  // DELETE /api/auth/passkeys/:id
  router.delete('/:id', async (c) => {
    await deletePasskey(db, c.get('userId') as string, Number(c.req.param('id')));
    return c.json({ ok: true });
  });

  return router;
}

/** Sign-in. Unauthenticated by construction. */
export function createPasskeyLoginRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // POST /api/auth/passkey/options
  router.post('/options', async (c) => {
    const body = await parseOptionalBody(c, LoginOptionsBody);
    return c.json({
      options: await beginPasskeyAuthentication(db, relyingParty(c), {
        email: body.email ?? null,
        ipAddress: clientIp(c),
      }),
    });
  });

  // POST /api/auth/passkey/verify
  router.post('/verify', async (c) => {
    const body = await parseBody(c, AuthenticationBody);
    const issued = await signInWithPasskey(db, c.env.JWT_SECRET, relyingParty(c), body, {
      sessionName: body.sessionName ?? null,
      userAgent: userAgent(c),
      ipAddress: clientIp(c),
    });
    // `mfaRequired: false` is stated rather than omitted: the password flow returns
    // it, and a client branching on its presence must not read a passkey sign-in as
    // an unfinished one.
    return c.json({ ...issued, mfaRequired: false });
  });

  return router;
}
