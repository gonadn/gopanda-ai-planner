// Copied from gopanda-mobile src/auth/nativeGoogle.ts (2026-12-16), unchanged. Same Google web client ID as gopanda-mobile:
// the API accepts its ID tokens (GOOGLE_CLIENT_ID); Android also needs an OAuth client for this app's package + SHA-1.
import { Platform } from 'react-native';
import Constants from 'expo-constants';

export function nativeGoogleReadiness(): 'ready' | 'development_build_required' | 'google_not_configured' {
  if (Platform.OS === 'web' || Constants.appOwnership === 'expo') return 'development_build_required';
  if (!process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim().endsWith('.apps.googleusercontent.com') ||
      (Platform.OS === 'ios' && !process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim().endsWith('.apps.googleusercontent.com'))) return 'google_not_configured';
  return 'ready';
}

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

export async function clearNativeGoogleAccount(): Promise<void> {
  if (nativeGoogleReadiness() !== 'ready') return;
  const { GoogleSignin } = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
  await GoogleSignin.signOut();
}
