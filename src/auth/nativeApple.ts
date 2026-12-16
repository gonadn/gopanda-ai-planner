// Copied from gopanda-mobile src/auth/nativeApple.ts (2026-12-16), unchanged.
import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';

/** Sign in with Apple is offered on iOS only (Android hides the button). */
export async function isAppleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/** Body for POST /api/auth/signin/customer-native/apple. */
export interface AppleSignInPayload {
  identity_token: string;
  raw_nonce: string;
  full_name?: { givenName?: string; familyName?: string };
}

/**
 * Native Sign in with Apple. Apple gets the SHA-256 (hex) of a one-time nonce, the API gets the raw
 * nonce and checks the hash in the identity token. Returns null when the user cancels.
 */
export async function getAppleSignInPayload(): Promise<AppleSignInPayload | null> {
  const rawNonce = Array.from(Crypto.getRandomBytes(32), b => b.toString(16).padStart(2, '0')).join('');
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!credential.identityToken) return null;
    // Apple sends the name only on the first sign-in with this app.
    const name = credential.fullName;
    const fullName = name?.givenName || name?.familyName
      ? { givenName: name.givenName ?? undefined, familyName: name.familyName ?? undefined }
      : undefined;
    return { identity_token: credential.identityToken, raw_nonce: rawNonce, ...(fullName ? { full_name: fullName } : {}) };
  } catch (error: any) {
    if (error?.code === 'ERR_REQUEST_CANCELED') return null;
    throw error;
  }
}
