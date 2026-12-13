/**
 * Build-time settings (Expo inlines only EXPO_PUBLIC_* names). Values come from .env locally and from EAS environment
 * variables in builds; see .env.example. No secret lives in this app (the sign-in key is a public key).
 */
export const appConfig = {
  /** GoPanda API root (…/api): same backend and customer sign-in as gopanda-mobile. */
  apiBaseUrl: (process.env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, ""),
  hasPublicKey: (process.env.EXPO_PUBLIC_KEY ?? "").includes("BEGIN PUBLIC KEY"),
};

export const UPLOAD_QUEUE_KEY = "gopanda.aiplanner.uploads.v1";
