// Copied from gopanda-mobile src/auth/refreshRecovery.ts (2026-12-13), unchanged. Keep in step with the original.
// Refresh-token rotation recovery for the customer session.
//
// The server rotates the refresh token on every refresh. When the rotation commits but
// the response never arrives (client timeout during an API cold start, dropped mobile
// connection), the app still holds the previous token. The server accepts that previous
// token ONCE within a short grace window (joserver REFRESH_TOKEN_REUSE_GRACE_SECONDS,
// default 120 s); later it is rejected and the customer is signed out. So after a
// refresh whose outcome is unknown, the app must try again promptly instead of waiting
// a minute or more.

/** The refresh call may wait for a cold-started API; a lost response costs more than a slow one. */
export const REFRESH_REQUEST_TIMEOUT_MS = 45_000;

/** Follow-up attempts after an unknown refresh outcome; all fall well inside the server's grace window. */
export const REFRESH_RECOVERY_DELAYS_MS: readonly number[] = [2_000, 6_000, 15_000, 30_000];

type MaybeHttpError = {
  isAxiosError?: boolean;
  response?: { status?: number };
};

/**
 * True when the refresh may or may not have been applied by the server, or the server
 * said "try later": no response at all (timeout, network), 408, 429 or 5xx.
 * 401/403 (session rejected), 409 (parallel rotation, see refreshWithConflictRetry) and other 4xx are
 * not retried by this schedule.
 */
export const isUnknownRefreshOutcome = (error: unknown): boolean => {
  if (!error || typeof error !== 'object' || (error as MaybeHttpError).isAxiosError !== true) return false;
  const status = (error as MaybeHttpError).response?.status;
  return status === undefined || status === 408 || status === 429 || status >= 500;
};

/** Delay before recovery attempt `attempt` (0-based), or null when the attempts are used up. */
export const refreshRecoveryDelay = (attempt: number): number | null =>
  Number.isInteger(attempt) && attempt >= 0 && attempt < REFRESH_RECOVERY_DELAYS_MS.length
    ? REFRESH_RECOVERY_DELAYS_MS[attempt]
    : null;

// Parallel refresh race (joserver V-3): when a refresh token was rotated by a parallel request moments
// ago and its one-time grace is spent, the server answers 409 (customer channel:
// `customer_refresh_conflict`, native/staff: `refresh_conflict`). Nothing was revoked: keep the newest
// stored session, wait briefly and retry once. A 409 is never a sign-out instruction.

/** Jittered wait before the single retry after a refresh conflict. */
export const REFRESH_CONFLICT_DELAY_MIN_MS = 300;
export const REFRESH_CONFLICT_DELAY_MAX_MS = 800;

export type RefreshFailureKind = 'conflict' | 'signout' | 'transient';

/** HTTP status of a failed refresh, when the server answered. */
export const refreshFailureStatus = (error: unknown): number | undefined => {
  const status = (error as MaybeHttpError | null | undefined)?.response?.status;
  return typeof status === 'number' ? status : undefined;
};

/**
 * 401/403: the session was rejected, sign out. 409: a parallel refresh rotated the token, keep the
 * session. Anything else (no response, 408, 429, 5xx, local error): transient, keep the session.
 */
export const classifyRefreshFailure = (error: unknown): RefreshFailureKind => {
  const status = refreshFailureStatus(error);
  if (status === 401 || status === 403) return 'signout';
  if (status === 409) return 'conflict';
  return 'transient';
};

/** 300-800 ms; `random` returns [0, 1) like Math.random. */
export const refreshConflictDelay = (random: () => number = Math.random): number => {
  const r = Math.min(Math.max(random(), 0), 1);
  return Math.round(REFRESH_CONFLICT_DELAY_MIN_MS + r * (REFRESH_CONFLICT_DELAY_MAX_MS - REFRESH_CONFLICT_DELAY_MIN_MS));
};

export interface ConflictRetryOptions<S, T> {
  /** The session the refresh starts with. */
  initial: S;
  /** One refresh request with the given session. */
  attempt: (session: S) => Promise<T>;
  /** The newest stored session (another request may have saved a rotated one), or null to reuse `initial`. */
  readLatest: () => Promise<S | null> | S | null;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

/**
 * Runs one refresh; on a 409 conflict waits 300-800 ms, re-reads the newest stored session and retries
 * exactly once. Any other failure, and a second conflict, is thrown to the caller (which must not sign
 * out on a 409). Resolves with the result and the session that produced it.
 */
export async function refreshWithConflictRetry<S, T>(
  options: ConflictRetryOptions<S, T>,
): Promise<{ result: T; used: S }> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  try {
    return { result: await options.attempt(options.initial), used: options.initial };
  } catch (error) {
    if (classifyRefreshFailure(error) !== 'conflict') throw error;
  }
  await sleep(refreshConflictDelay(options.random));
  const latest = (await options.readLatest()) ?? options.initial;
  return { result: await options.attempt(latest), used: latest };
}

/** One task in flight at a time: concurrent callers share the running promise. */
export function createSingleFlight<T>() {
  let running: Promise<T> | null = null;
  return {
    run(task: () => Promise<T>): Promise<T> {
      if (running) return running;
      const current = task();
      running = current;
      const clear = () => { if (running === current) running = null; };
      current.then(clear, clear);
      return current;
    },
    pending(): Promise<T> | null {
      return running;
    },
  };
}
