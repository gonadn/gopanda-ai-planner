// Copied from gopanda-mobile src/auth/socialSignInRules.ts (2026-12-16), unchanged.
/**
 * Google / Apple / Vipps sign-in for registered customers (joserver /api/auth/signin/social/mobile, db script 54).
 * Pure: no React Native imports, so node --test can run it.
 */
export type SocialProvider = 'google' | 'apple' | 'vipps';

export interface SignInButtons {
  password: boolean;
  google: boolean;
  /** native = iPhone/iPad Apple sheet; browser = Apple's web page (Android); null = hidden. */
  apple: 'native' | 'browser' | null;
  vipps: boolean;
}

/**
 * Buttons from the admin switches (App settings → Customer app). Without settings (loading, offline, older API) the
 * screen keeps today's buttons: password, Google, and Apple where the native sheet exists.
 */
export function signInButtons(
  settings: Record<string, boolean> | undefined,
  device: { appleNativeAvailable: boolean; isAndroid: boolean }
): SignInButtons {
  if (!settings || typeof settings['signin.password'] !== 'boolean') {
    return { password: true, google: true, apple: device.appleNativeAvailable ? 'native' : null, vipps: false };
  }
  const apple = settings['signin.apple'] === true
    ? device.appleNativeAvailable ? 'native' : device.isAndroid ? 'browser' : null
    : null;
  return {
    password: settings['signin.password'] !== false,
    google: settings['signin.google'] === true,
    apple,
    vipps: settings['signin.vipps'] === true,
  };
}

const SAFE_CODE = /^[a-z0-9_]{1,60}$/;

/** The browser sign-in's return URL: ?code=<one-time> or ?error=<code>. Anything else is ignored (null). */
export function parseSocialReturn(url: string, expectedPrefix: string): { code: string } | { error: string } | null {
  if (typeof url !== 'string' || !url.startsWith(expectedPrefix)) return null;
  const query = url.slice(url.indexOf('?') + 1);
  if (!url.includes('?') || !query) return null;
  const params = new Map<string, string>();
  for (const part of query.split('#')[0].split('&')) {
    const [key, value = ''] = part.split('=');
    try { params.set(decodeURIComponent(key), decodeURIComponent(value)); } catch { return null; }
  }
  const code = params.get('code');
  if (code && /^[A-Za-z0-9_-]{20,200}$/.test(code)) return { code };
  const error = params.get('error');
  if (error) return { error: SAFE_CODE.test(error) ? error : 'customer_request_failed' };
  return null;
}

/** Server refusal codes the screen explains; anything else is the generic failure text. */
export const SOCIAL_ERROR_CODES = [
  'not_registered', 'role_not_allowed', 'account_restricted', 'email_not_verified', 'account_ambiguous',
  'identity_conflict', 'method_disabled', 'identity_rejected', 'ticket_invalid', 'not_installed',
  'google_not_configured', 'apple_not_configured', 'vipps_not_configured',
] as const;

export function socialErrorKey(code: string): string {
  return (SOCIAL_ERROR_CODES as readonly string[]).includes(code) ? `social_${code}` : code;
}

/** Website to send someone without an account to (registration lives on the website). */
export function registrationUrl(variant: string, configured?: string): string {
  const base = configured?.trim().replace(/\/+$/, '') ||
    (variant === 'production' ? 'https://gopanda.no' : 'https://testweb.gopanda.no');
  return `${base}/auth/register`;
}
