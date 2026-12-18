// Copied from gopanda-mobile src/auth/CustomerAuthProvider.tsx (2026-12-13; Google / Apple / Vipps 2026-12-16).
// Changes: no push-token unregistration (no push in this app yet); the browser sign-in returns to this app's own
// scheme. The session handling (single flight refresh, 409 conflict retry, unknown-outcome recovery, two-slot
// SecureStore) is unchanged.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { passwordSignIn, refreshCustomer, revokeCustomer, socialRequest, socialStartUrl } from './customerApi';
import { parseSocialReturn } from './socialSignInRules';
import { getNativeGoogleIdToken, clearNativeGoogleAccount } from './nativeGoogle';
import { getAppleSignInPayload } from './nativeApple';
import { loadCustomerSession, saveCustomerSession, clearCustomerSession } from './customerStorage';
import { CustomerSession, normalizeCustomerSession, safeApiFailure, shouldRefresh } from './customerSession';
import {
  classifyRefreshFailure, createSingleFlight, isUnknownRefreshOutcome, refreshRecoveryDelay, refreshWithConflictRetry,
} from './refreshRecovery';

interface CustomerAuth {
  session: CustomerSession | null;
  restoring: boolean;
  busy: boolean;
  warning: string | null;
  login: (email: string, password: string, remember: boolean) => Promise<void>;
  loginGoogle: (remember: boolean) => Promise<boolean>;
  /** Sign in with Apple: the native sheet on iPhone/iPad. */
  loginApple: (remember: boolean) => Promise<boolean>;
  /** Vipps (every device) and Apple on Android: the provider's page in a browser sheet, back to this app. */
  loginBrowser: (provider: 'vipps' | 'apple', remember: boolean) => Promise<boolean>;
  signout: () => Promise<void>;
  refresh: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}

const Context = createContext<CustomerAuth | null>(null);
export const CustomerAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<CustomerSession | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const current = useRef<CustomerSession | null>(null);
  const remembered = useRef(false);
  const epoch = useRef(0);
  const activeLogin = useRef(false);
  const rotation = useRef(createSingleFlight<void>());
  const lastRotation = useRef<{ previousRefresh: string; next: CustomerSession } | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(true);
  const retryAfter = useRef(0);
  const recoveryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryAttempt = useRef(0);
  const recoveryRefresh = useRef<(() => Promise<void>) | null>(null);
  const cancelRecovery = useCallback(() => {
    if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
    recoveryTimer.current = null;
    recoveryAttempt.current = 0;
  }, []);
  const scheduleRecovery = useCallback((expected: number): number | null => {
    const wait = refreshRecoveryDelay(recoveryAttempt.current);
    if (wait === null) {
      recoveryAttempt.current = 0;
      return null;
    }
    recoveryAttempt.current += 1;
    if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
    recoveryTimer.current = setTimeout(() => {
      recoveryTimer.current = null;
      if (!mounted.current || expected !== epoch.current) return;
      void recoveryRefresh.current?.().catch(() => undefined);
    }, wait);
    return wait;
  }, []);

  const storageWrite = useCallback((task: () => Promise<void>) => {
    const next = writes.current.catch(() => undefined).then(task);
    writes.current = next;
    return next;
  }, []);

  const commit = useCallback(async (next: CustomerSession, persist: boolean, expected: number) => {
    if (expected !== epoch.current || !mounted.current) return;
    current.current = next;
    remembered.current = persist;
    setSession(next);
    setWarning(null);
    try {
      await storageWrite(async () => {
        if (expected !== epoch.current) return;
        if (persist) await saveCustomerSession(next);
        else await clearCustomerSession();
      });
    } catch {
      if (expected === epoch.current && mounted.current) setWarning('customer_storage_failed');
    }
  }, [storageWrite]);

  const refresh = useCallback((): Promise<void> => {
    const pending = rotation.current.pending();
    if (pending) return pending;
    const previous = current.current;
    if (!previous || !remembered.current) return Promise.resolve();
    const expected = epoch.current;
    return rotation.current.run(async () => {
      try {
        const { result: raw, used } = await refreshWithConflictRetry({
          initial: previous,
          attempt: refreshCustomer,
          readLatest: async () => {
            if (expected !== epoch.current) return null;
            const live = current.current;
            if (live && live.refreshToken !== previous.refreshToken) return live;
            const stored = await loadCustomerSession().catch(() => null);
            return stored && stored.userId.toLowerCase() === previous.userId.toLowerCase() ? stored : live;
          },
        });
        const next = normalizeCustomerSession(raw, used);
        lastRotation.current = { previousRefresh: previous.refreshToken, next };
        if (expected !== epoch.current || !current.current) return;
        await commit(next, true, expected);
        retryAfter.current = 0;
        if (expected === epoch.current) cancelRecovery();
      } catch (error) {
        if (expected !== epoch.current || !mounted.current) return;
        const failure = safeApiFailure(error);
        if (classifyRefreshFailure(error) === 'signout') {
          cancelRecovery();
          epoch.current++;
          current.current = null;
          remembered.current = false;
          setSession(null);
          setWarning('customer_session_expired');
          await storageWrite(clearCustomerSession).catch(() => setWarning('customer_storage_failed'));
        } else {
          const recovery = isUnknownRefreshOutcome(error) ? scheduleRecovery(expected) : null;
          if (recovery === null) recoveryAttempt.current = 0;
          retryAfter.current = Date.now() + (recovery ?? 60_000);
          setWarning('customer_refresh_unavailable');
        }
        throw new Error(failure.code);
      }
    });
  }, [cancelRecovery, commit, scheduleRecovery, storageWrite]);

  useEffect(() => {
    recoveryRefresh.current = refresh;
    return () => { recoveryRefresh.current = null; };
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    const expected = epoch.current;
    void (async () => {
      try {
        const saved = await loadCustomerSession();
        if (!mounted.current || expected !== epoch.current) return;
        if (saved) {
          current.current = saved;
          remembered.current = true;
          setSession(saved);
          await refresh().catch(() => undefined);
        }
      } catch {
        if (mounted.current && expected === epoch.current) setWarning('customer_storage_failed');
      } finally { if (mounted.current && !cancelled) setRestoring(false); }
    })();
    return () => { cancelled = true; mounted.current = false; epoch.current++; cancelRecovery(); };
  }, [cancelRecovery, refresh]);

  useEffect(() => {
    const check = () => {
      if (AppState.currentState !== 'active' || !remembered.current || !current.current ||
          Date.now() < retryAfter.current) return;
      if (shouldRefresh(current.current)) void refresh().catch(() => undefined);
    };
    const timer = setInterval(check, 30_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [refresh]);

  const runLogin = useCallback(async (fetchSession: () => Promise<any | null>, remember: boolean): Promise<boolean> => {
    if (activeLogin.current) return false;
    activeLogin.current = true;
    cancelRecovery();
    const expected = ++epoch.current;
    setBusy(true);
    setWarning(null);
    try {
      const raw = await fetchSession();
      if (raw === null || expected !== epoch.current) return false;
      await commit(normalizeCustomerSession(raw), remember, expected);
      return true;
    } finally {
      activeLogin.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [cancelRecovery, commit]);

  const login = useCallback(async (email: string, password: string, remember: boolean) => {
    await runLogin(() => passwordSignIn(email, password), remember);
  }, [runLogin]);

  const loginGoogle = useCallback((remember: boolean) => runLogin(async () => {
    const idToken = await getNativeGoogleIdToken();
    // Registered customers only (the server never creates an account from a Google sign-in).
    return idToken ? socialRequest('google', { id_token: idToken }) : null;
  }, remember), [runLogin]);

  const loginApple = useCallback((remember: boolean) => runLogin(async () => {
    const payload = await getAppleSignInPayload();
    return payload ? socialRequest('apple', { identity_token: payload.identity_token, raw_nonce: payload.raw_nonce }) : null;
  }, remember), [runLogin]);

  const loginBrowser = useCallback((provider: 'vipps' | 'apple', remember: boolean) => runLogin(async () => {
    // This variant's scheme (gopanda-ai-planner, -test, -dev); joserver allows it for the customer app's social sign-in.
    const returnUrl = `${Constants.expoConfig?.scheme}://auth/social`;
    const result = await WebBrowser.openAuthSessionAsync(socialStartUrl(provider, returnUrl), returnUrl);
    if (result.type !== 'success') return null;
    const outcome = parseSocialReturn(result.url, returnUrl);
    if (!outcome) throw new Error('customer_request_failed');
    if ('error' in outcome) throw new Error(outcome.error);
    return socialRequest('exchange', { code: outcome.code });
  }, remember), [runLogin]);

  const signout = useCallback(async () => {
    const previous = current.current;
    const pendingRotation = rotation.current.pending();
    cancelRecovery();
    epoch.current++;
    current.current = null;
    remembered.current = false;
    setSession(null);
    setWarning(null);
    setBusy(true);
    try {
      await storageWrite(clearCustomerSession);
      await pendingRotation?.catch(() => undefined);
      if (previous) {
        const latest = lastRotation.current?.previousRefresh === previous.refreshToken
          ? lastRotation.current.next : previous;
        await revokeCustomer(latest);
      }
    } catch {
      if (mounted.current) setWarning('customer_signout_unavailable');
    } finally {
      await clearNativeGoogleAccount().catch(() => undefined);
      if (mounted.current) setBusy(false);
    }
  }, [cancelRecovery, storageWrite]);

  const getAccessToken = useCallback(async () => {
    if (!current.current) return null;
    if (shouldRefresh(current.current) && remembered.current) await refresh();
    const now = current.current;
    if (!now) return null;
    if (now.expiresAt && now.expiresAt <= Date.now()) throw new Error('customer_session_expired');
    return now.accessToken;
  }, [refresh]);

  return <Context.Provider value={{ session, restoring, busy, warning, login, loginGoogle, loginApple, loginBrowser, signout, refresh, getAccessToken }}>{children}</Context.Provider>;
};

export function useCustomerAuth(): CustomerAuth {
  const context = useContext(Context);
  if (!context) throw new Error('CustomerAuthProvider is required');
  return context;
}
