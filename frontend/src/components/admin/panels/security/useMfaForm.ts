import { useState } from 'react';
import { sanitizeTotp } from './securityAction';

export type MfaMode = 'totp' | 'recovery';

/**
 * Form state for the MFA card: the TOTP / recovery-code entry, which of the two
 * is active, the manual-entry key shown during setup and the freshly issued
 * recovery codes. Held by the panel (not the card) so it survives the card
 * unmounting while the user selection changes.
 */
export function useMfaForm() {
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [mode, setMode] = useState<MfaMode>('totp');
  const [manualKey, setManualKey] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  return {
    code, setCode: (v: string) => setCode(sanitizeTotp(v)),
    recoveryCode, setRecoveryCode,
    mode, setMode,
    manualKey, setManualKey,
    recoveryCodes, setRecoveryCodes,
    /** The value entered for the active mode. */
    activeValue: mode === 'totp' ? code : recoveryCode,
    /** Updates the field for the active mode (TOTP is sanitised to six digits). */
    setActiveValue: (v: string) => (mode === 'totp' ? setCode(sanitizeTotp(v)) : setRecoveryCode(v)),
    /** Credential payload for the disable / regenerate calls. */
    credential: (): { code: string } | { recoveryCode: string } =>
      mode === 'totp' ? { code } : { recoveryCode },
  };
}

export type MfaForm = ReturnType<typeof useMfaForm>;
