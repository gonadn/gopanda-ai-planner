// Copied from gopanda-mobile src/auth/nativeGoogle.ts (2026-12-13), same behaviour. Native Google sign-in
// (@react-native-google-signin/google-signin): the ID token goes to POST /api/auth/signin/social/mobile/google,
// which signs in registered customers only. EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is the audience the backend checks;
// EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID belongs to this app's iOS bundle ID (one per variant, set per EAS environment).
import { Platform } from 'react-native';
import Constants from 'expo-constants';

export type GoogleReadiness = 'ready' | 'development_build_required' | 'google_not_configured';

const isClientId = (value: string | undefined) => Boolean(value?.trim().endsWith('.apps.googleusercontent.com'));

export function nativeGoogleReadiness(): GoogleReadiness {
  if (Platform.OS === 'web' || Constants.appOwnership === 'expo') return 'development_build_required';
  if (!isClientId(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID) ||
      (Platform.OS === 'ios' && !isClientId(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID))) return 'google_not_configured';
  return 'ready';
}

/** The Google ID token, or null when the customer cancelled. Errors carry a fixed safe code only. */
export async function getNativeGoogleIdToken(): Promise<string | null> {
  const readiness = nativeGoogleReadiness();
  if (readiness !== 'ready') throw new Error(readiness);
  // Do not load the native module in Expo Go or a browser build.
  let sdk: typeof import('@react-native-google-signin/google-signin');
  try { sdk = require('@react-native-google-signin/google-signin'); }
  catch { throw new Error('development_build_required'); }
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = sdk;
  try {
    GoogleSignin.configure({
      webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim(),
      iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim(),
      offlineAccess: false,
    });
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const result = await GoogleSignin.signIn();
    if (!isSuccessResponse(result)) return null;
    if (!result.data.idToken) throw new Error('google_id_token_missing');
    return result.data.idToken;
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) return null;
    // Native errors may expose platform IDs. Only return a safe fixed code.
    throw new Error('native_google_signin_failed');
  }
}

/** Forget the chosen Google account on sign-out, so the next Google sign-in shows the account picker again. */
export async function clearNativeGoogleAccount(): Promise<void> {
  if (nativeGoogleReadiness() !== 'ready') return;
  const { GoogleSignin } = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
  await GoogleSignin.signOut();
}
