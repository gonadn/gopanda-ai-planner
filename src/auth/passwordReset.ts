// Copied from gopanda-mobile src/auth/passwordReset.ts (2026-12-16), unchanged.
import axios from 'axios';
import { customerApiRoot } from './customerApi';
import { normalizeResetCode, normalizeResetEmail } from './passwordResetRules';

export * from './passwordResetRules';

async function resetRequest(operation: '/request' | '/confirm', payload: object): Promise<void> {
  // Unauthenticated, body-only JSON; never log the payload (it may contain the code or password).
  await axios.post(`${customerApiRoot()}/auth/customer/password-reset${operation}`, payload, {
    timeout: 20_000, withCredentials: false,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  });
}

/** Always resolves for a well-formed email when the server accepts it (202); never reveals account existence. */
export function requestPasswordReset(email: string): Promise<void> {
  return resetRequest('/request', { email: normalizeResetEmail(email) });
}

/** On success the server signs the customer out on all devices. */
export function confirmPasswordReset(email: string, code: string, newPassword: string): Promise<void> {
  return resetRequest('/confirm', { email: normalizeResetEmail(email), code: normalizeResetCode(code), newPassword });
}
