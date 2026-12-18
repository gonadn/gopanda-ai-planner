// Copied from gopanda-mobile src/auth/passwordResetRules.ts (2026-12-16), unchanged.
// Pure, dependency-free helpers for the customer password-reset flow.

export type PasswordResetErrorCode =
  | 'invalid_or_expired_code'
  | 'weak_password'
  | 'rate_limited'
  | 'password_reset_unavailable'
  | 'invalid_request';

const KNOWN_CODES: readonly PasswordResetErrorCode[] = [
  'invalid_or_expired_code', 'weak_password', 'rate_limited', 'password_reset_unavailable', 'invalid_request',
];

export const RESET_CODE_LENGTH = 8;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export function normalizeResetEmail(email: string): string {
  return email.trim();
}

export function isWellFormedEmail(email: string): boolean {
  return /^\S+@\S+\.\S+$/.test(normalizeResetEmail(email));
}

/** Removes spaces and dashes users may type or paste ("1234 5678", "1234-5678"). */
export function normalizeResetCode(code: string): string {
  return code.replace(/[\s-]/g, '');
}

export function isValidResetCode(code: string): boolean {
  return new RegExp(`^\\d{${RESET_CODE_LENGTH}}$`).test(normalizeResetCode(code));
}

/** 10–128 characters (code points) and not equal to the email (trimmed, case-insensitive). */
export function isAcceptablePassword(password: string, email: string): boolean {
  const length = [...password].length;
  if (length < PASSWORD_MIN || length > PASSWORD_MAX) return false;
  const normalizedEmail = normalizeResetEmail(email).toLowerCase();
  return !normalizedEmail || password.trim().toLowerCase() !== normalizedEmail;
}

export type ConfirmValidation = 'resetCodeFormat' | 'weak_password' | 'passwordMismatch' | null;

/** Client-side checks before /confirm; returns an i18n key or null when the input may be sent. */
export function validateConfirmInput(input: { email: string; code: string; password: string; repeat: string }): ConfirmValidation {
  if (!isValidResetCode(input.code)) return 'resetCodeFormat';
  if (!isAcceptablePassword(input.password, input.email)) return 'weak_password';
  if (input.password !== input.repeat) return 'passwordMismatch';
  return null;
}

/**
 * Maps any thrown request error to a fixed reset error code. The backend nests the code at
 * response.data.error.code; raw server text is never surfaced.
 */
export function passwordResetFailureCode(error: unknown): PasswordResetErrorCode {
  const response = (error as { response?: { status?: unknown; data?: unknown } } | null)?.response;
  if (response?.status === 429) return 'rate_limited';
  const data = response?.data as { error?: { code?: unknown }; code?: unknown } | undefined;
  const candidate = data?.error?.code ?? data?.code;
  if (typeof candidate === 'string' && (KNOWN_CODES as readonly string[]).includes(candidate)) {
    return candidate as PasswordResetErrorCode;
  }
  if (response?.status === 400) return 'invalid_request';
  return 'password_reset_unavailable';
}
