// Copied from gopanda-mobile src/auth/customerApi.ts (2026-12-13). Changes: password and Google sign-in only (Apple /
// Vipps need allowed return schemes for this app; see README). Same backend endpoints:
// POST /api/auth/signin/customer-native (encrypted credentials), /refresh, /signout, /api/auth/signin/social/mobile/google.
import axios from 'axios';
import * as Crypto from 'expo-crypto';
import forge from 'node-forge';
import type { CustomerSession } from './customerSession';
import { REFRESH_REQUEST_TIMEOUT_MS } from './refreshRecovery';

/** Validated API root (…/api; https required except http in __DEV__); shared by all customer auth calls. */
export function customerApiRoot(): string {
  const raw = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (!raw) throw new Error('customer_api_not_configured');
  const value = /\/api$/i.test(raw) ? raw : `${raw}/api`;
  const url = new URL(value);
  if (url.protocol !== 'https:' && !(typeof __DEV__ !== 'undefined' && __DEV__ && url.protocol === 'http:')) {
    throw new Error('customer_api_requires_https');
  }
  if (url.username || url.password || url.search || url.hash) throw new Error('customer_api_invalid');
  return value;
}

function apiBase(): string {
  return `${customerApiRoot()}/auth/signin/customer-native`;
}

export async function customerRequest(operation: string, payload: object, timeoutMs = 20_000): Promise<any> {
  // Body-only native credentials: no cookie jar, URLs, headers or console dumps.
  const response = await axios.post(`${apiBase()}${operation}`, payload, {
    timeout: timeoutMs, withCredentials: false,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  });
  return response.data;
}

/** Google for registered customers: POST /auth/signin/social/mobile/google (never creates an account). */
export async function googleSignIn(idToken: string): Promise<any> {
  const response = await axios.post(`${customerApiRoot()}/auth/signin/social/mobile/google`, { id_token: idToken }, {
    timeout: 20_000, withCredentials: false,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  });
  return response.data;
}

export async function passwordSignIn(email: string, password: string): Promise<any> {
  const pem = (process.env.EXPO_PUBLIC_KEY ?? '').replace(/\\n/g, '\n').trim();
  if (!pem.startsWith('-----BEGIN PUBLIC KEY-----')) throw new Error('customer_public_key_missing');
  const key = forge.pki.publicKeyFromPem(pem);
  const seed = Array.from(Crypto.getRandomBytes(32), b => String.fromCharCode(b)).join('');
  const bytes = forge.util.encodeUtf8(JSON.stringify({ username: email.trim(), password }));
  const message = forge.util.encode64(key.encrypt(bytes, 'RSA-OAEP', {
    md: forge.md.sha256.create(), mgf1: { md: forge.md.sha256.create() }, seed,
  }));
  return customerRequest('', { message });
}

export function refreshCustomer(session: CustomerSession): Promise<any> {
  // Longer than other auth calls: a cold-started API can take 10-20 s, and a response lost
  // to a client timeout leaves the app holding a rotated-out refresh token.
  return customerRequest('/refresh', { access_token: session.accessToken, refresh_token: session.refreshToken },
    REFRESH_REQUEST_TIMEOUT_MS);
}

export function revokeCustomer(session: CustomerSession): Promise<any> {
  return customerRequest('/signout', { access_token: session.accessToken, refresh_token: session.refreshToken });
}
