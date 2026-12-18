// Which sign-in screen text explains a Google sign-in failure. Codes come from safeApiFailure(): the backend's
// refusal codes (POST /auth/signin/social/mobile/google, same list as gopanda-mobile socialSignInRules.ts) or the
// fixed local codes thrown by nativeGoogle.ts. Anything else gets the generic text.
export type GoogleFailureKey =
  | "signin.google.notRegistered"
  | "signin.google.notAllowed"
  | "signin.google.ambiguous"
  | "signin.google.emailNotVerified"
  | "signin.google.conflict"
  | "signin.google.unavailable"
  | "signin.google.devBuild"
  | "signin.google.failed";

const BY_CODE: Record<string, GoogleFailureKey> = {
  not_registered: "signin.google.notRegistered",
  role_not_allowed: "signin.google.notAllowed",
  account_restricted: "signin.google.notAllowed",
  account_ambiguous: "signin.google.ambiguous",
  email_not_verified: "signin.google.emailNotVerified",
  identity_conflict: "signin.google.conflict",
  google_not_configured: "signin.google.unavailable",
  method_disabled: "signin.google.unavailable",
  not_installed: "signin.google.unavailable",
  development_build_required: "signin.google.devBuild",
};

export function googleFailureKey(code: string): GoogleFailureKey {
  return Object.hasOwn(BY_CODE, code) ? BY_CODE[code] : "signin.google.failed";
}
