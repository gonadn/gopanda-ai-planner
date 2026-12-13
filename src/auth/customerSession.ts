// Copied from gopanda-mobile src/auth/customerSession.ts (2026-12-13), unchanged. Keep in step with the original.
export interface CustomerSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
  provider: string;
  email: string;
  displayName: string;
  expiresAt: number;
  refreshedAt: number;
}

/** Expiry is a scheduling hint only. The server verifies every token. */
export function tokenExpiry(token: string): number {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    // RN provides atob; decoding never authorizes a user locally.
    const payload = JSON.parse(atob(part));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : 0;
  } catch { return 0; }
}

export function normalizeCustomerSession(raw: any, previous?: CustomerSession): CustomerSession {
  const envelope = raw?.session ?? raw;
  const accessToken = envelope?.access_token;
  const refreshToken = raw?.refresh_token ?? envelope?.refresh_token;
  const user = raw?.data ?? raw?.user ?? envelope?.user;
  const userId = raw?.userId ?? envelope?.userId ?? user?.UserId ?? previous?.userId;
  if (typeof accessToken !== 'string' || !accessToken ||
      typeof refreshToken !== 'string' || !refreshToken ||
      typeof userId !== 'string' || !userId) {
    throw new Error('customer_session_invalid');
  }
  if (previous && userId.toLowerCase() !== previous.userId.toLowerCase()) {
    throw new Error('customer_session_identity_changed');
  }
  return {
    accessToken, refreshToken, userId,
    provider: raw?.provider ?? envelope?.provider ?? previous?.provider ?? 'pandaProvider',
    email: user?.Email ?? user?.email ?? envelope?.email ?? previous?.email ?? '',
    displayName: user?.Fullname ?? user?.name ??
      ([user?.Firstname, user?.Lastname].filter(Boolean).join(' ') || previous?.displayName || ''),
    expiresAt: tokenExpiry(accessToken), refreshedAt: Date.now(),
  };
}

export function shouldRefresh(session: CustomerSession, now = Date.now()): boolean {
  return now - session.refreshedAt >= 15 * 60_000 ||
    (session.expiresAt > 0 && session.expiresAt - now <= 120_000);
}

export function safeApiFailure(error: any): { status?: number; code: string } {
  const candidate = error?.response?.data?.code ?? error?.code ?? error?.message;
  return {
    status: typeof error?.response?.status === 'number' ? error.response.status : undefined,
    code: typeof candidate === 'string' && /^[a-zA-Z0-9_]{1,80}$/.test(candidate)
      ? candidate : 'customer_request_failed',
  };
}
