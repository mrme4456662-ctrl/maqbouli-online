const BIOMETRIC_ENABLED_KEY = 'mqb_bio_enabled_v1';
const BIOMETRIC_CRED_ID_KEY = 'mqb_bio_cred_id_v1';
const BIOMETRIC_USER_KEY = 'mqb_bio_user_v1';

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function isPlatformBiometricSupported(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
    ) {
      return false;
    }
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function isBiometricLockEnabled(accountId: string): boolean {
  try {
    return (
      window.localStorage.getItem(BIOMETRIC_ENABLED_KEY) === '1' &&
      window.localStorage.getItem(BIOMETRIC_USER_KEY) === accountId
    );
  } catch {
    return false;
  }
}

export function hasRegisteredBiometricCredential(accountId: string): boolean {
  try {
    return Boolean(
      window.localStorage.getItem(BIOMETRIC_CRED_ID_KEY) &&
        window.localStorage.getItem(BIOMETRIC_USER_KEY) === accountId,
    );
  } catch {
    return false;
  }
}

export async function enableBiometricLock(accountId: string, displayName: string): Promise<'webauthn' | 'pin_fallback'> {
  const supported = await isPlatformBiometricSupported();
  if (supported) {
    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const userId = new TextEncoder().encode(accountId.slice(0, 64));
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'المقبولي أونلاين' },
          user: {
            id: userId,
            name: accountId,
            displayName: displayName || 'مستخدم المقبولي',
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 45000,
        },
      })) as PublicKeyCredential | null;

      if (cred && cred.rawId) {
        window.localStorage.setItem(BIOMETRIC_CRED_ID_KEY, bufferToBase64Url(cred.rawId));
        window.localStorage.setItem(BIOMETRIC_USER_KEY, accountId);
        window.localStorage.setItem(BIOMETRIC_ENABLED_KEY, '1');
        return 'webauthn';
      }
    } catch {
      // Fall through cleanly to PIN app-lock mode if WebView blocks WebAuthn
    }
  }

  window.localStorage.setItem(BIOMETRIC_USER_KEY, accountId);
  window.localStorage.setItem(BIOMETRIC_ENABLED_KEY, '1');
  window.localStorage.removeItem(BIOMETRIC_CRED_ID_KEY);
  return 'pin_fallback';
}

export function disableBiometricLock(): void {
  try {
    window.localStorage.removeItem(BIOMETRIC_ENABLED_KEY);
    window.localStorage.removeItem(BIOMETRIC_CRED_ID_KEY);
    window.localStorage.removeItem(BIOMETRIC_USER_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function verifyBiometricUnlock(accountId: string): Promise<boolean> {
  try {
    const credIdB64 = window.localStorage.getItem(BIOMETRIC_CRED_ID_KEY);
    const storedUser = window.localStorage.getItem(BIOMETRIC_USER_KEY);
    if (!credIdB64 || storedUser !== accountId) return false;
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const idBytes = base64UrlToBytes(credIdB64);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            type: 'public-key',
            id: idBytes.buffer as ArrayBuffer,
          },
        ],
        userVerification: 'required',
        timeout: 45000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}
