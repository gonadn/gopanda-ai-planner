// Copied from gopanda-mobile src/auth/customerStorage.ts (2026-12-13). Change: this app's own SecureStore key.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { CustomerSession } from './customerSession';

const KEY = 'gopanda.aiplanner.customer.v1';
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const CHUNK_SIZE = 1200;
const MAX_CHUNKS = 16;

/** Two slots: publish the pointer only after the complete rotated session is saved. */
export async function saveCustomerSession(session: CustomerSession): Promise<void> {
  if (Platform.OS === 'web') throw new Error('native_customer_build_required');
  const current = await SecureStore.getItemAsync(`${KEY}.active`);
  const slot = current === 'a' ? 'b' : 'a';
  const serialized = JSON.stringify(session);
  const count = Math.ceil(serialized.length / CHUNK_SIZE);
  if (count > MAX_CHUNKS) throw new Error('customer_session_too_large');
  for (let i = 0; i < count; i++) {
    await SecureStore.setItemAsync(`${KEY}.${slot}.${i}`, serialized.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE), OPTIONS);
  }
  await SecureStore.setItemAsync(`${KEY}.${slot}.count`, String(count), OPTIONS);
  await SecureStore.setItemAsync(`${KEY}.active`, slot, OPTIONS);
}

export async function loadCustomerSession(): Promise<CustomerSession | null> {
  if (Platform.OS === 'web') return null;
  const slot = await SecureStore.getItemAsync(`${KEY}.active`);
  if (slot !== 'a' && slot !== 'b') return null;
  const count = Number(await SecureStore.getItemAsync(`${KEY}.${slot}.count`));
  if (!Number.isInteger(count) || count < 1 || count > MAX_CHUNKS) throw new Error('customer_storage_invalid');
  let text = '';
  for (let i = 0; i < count; i++) {
    const chunk = await SecureStore.getItemAsync(`${KEY}.${slot}.${i}`);
    if (chunk === null) throw new Error('customer_storage_invalid');
    text += chunk;
  }
  const session = JSON.parse(text);
  if (typeof session?.accessToken !== 'string' || !session.accessToken ||
      typeof session?.refreshToken !== 'string' || !session.refreshToken ||
      typeof session?.userId !== 'string' || !session.userId ||
      !Number.isFinite(session.refreshedAt) || !Number.isFinite(session.expiresAt)) {
    throw new Error('customer_storage_invalid');
  }
  return session;
}

export async function clearCustomerSession(): Promise<void> {
  if (Platform.OS === 'web') return;
  await SecureStore.deleteItemAsync(`${KEY}.active`);
  for (const slot of ['a', 'b']) {
    for (let i = 0; i < MAX_CHUNKS; i++) await SecureStore.deleteItemAsync(`${KEY}.${slot}.${i}`);
    await SecureStore.deleteItemAsync(`${KEY}.${slot}.count`);
  }
}

export async function getPreference(name: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try { return typeof localStorage !== 'undefined' ? localStorage.getItem(`${KEY}.${name}`) : null; }
    catch { return null; }
  }
  return SecureStore.getItemAsync(`${KEY}.${name}`);
}

export async function setPreference(name: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(`${KEY}.${name}`, value);
    return;
  }
  await SecureStore.setItemAsync(`${KEY}.${name}`, value, OPTIONS);
}
