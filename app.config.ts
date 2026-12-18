import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * GoPanda Vision: a separate customer app (own repo, bundle ID, scheme and EAS project) where a GoPanda customer
 * plans a renovation project before publishing Panda Anbud requests. Customers sign in with their existing GoPanda
 * customer account (same backend sign-in as gopanda-mobile).
 *
 * The variant comes from APP_VARIANT (set per profile in eas.json); a local `expo start` / `expo run` without it is
 * "development". Continuous Native Generation: android/ and ios/ are generated and never committed.
 */
export type Variant = "development" | "preview" | "production";

// EAS project: @gonadns-team/gopanda-vision-app (extra.eas.projectId in app.json, written by `eas init`).
// The app schemes below keep the technical name: the backend allows those return URLs.
export const EAS_OWNER = "gonadns-team";
export const SLUG = "gopanda-vision-app";

export const VARIANTS: Record<Variant, { name: string; id: string; scheme: string }> = {
  development: { name: "GoPanda Vision DEV", id: "com.gopanda.aiplanner", scheme: "gopanda-ai-planner-dev" },
  preview: { name: "GoPanda Vision TEST", id: "com.gopanda.aiplanner.preview", scheme: "gopanda-ai-planner-test" },
  production: { name: "GoPanda Vision", id: "com.gopanda.aiplanner", scheme: "gopanda-ai-planner" },
};

export function resolveVariant(raw = process.env.APP_VARIANT): Variant {
  const value = (raw ?? "development").trim().toLowerCase();
  if (value === "development" || value === "preview" || value === "production") return value;
  throw new Error(`APP_VARIANT must be development, preview or production (got "${value}").`);
}

/**
 * The iOS URL scheme Google sign-in returns to: the iOS client ID reversed. Undefined when no valid client ID.
 * Kept in this file: Expo loads app.config.ts on its own, and it cannot import other TypeScript files.
 */
export function googleIosUrlScheme(iosClientId: string | undefined): string | undefined {
  const id = iosClientId?.trim();
  const suffix = ".apps.googleusercontent.com";
  if (!id?.endsWith(suffix) || id.length === suffix.length) return undefined;
  return `com.googleusercontent.apps.${id.slice(0, -suffix.length)}`;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = resolveVariant();
  const v = VARIANTS[variant];
  const projectId: string | undefined = config.extra?.eas?.projectId;
  // Google sign-in on iOS returns to the reversed iOS client ID. Each variant has its own iOS client (its own bundle
  // ID), set as EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID in that EAS environment. Without it the plugin is left out and the
  // sign-in screen hides the Google button. Changing the client ID changes native config: build again.
  const googleIosScheme = googleIosUrlScheme(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
  return {
    ...config,
    name: v.name,
    slug: SLUG,
    owner: EAS_OWNER,
    version: config.version ?? "1.0.0",
    scheme: v.scheme,
    android: { ...config.android, package: v.id },
    ios: { ...config.ios, bundleIdentifier: v.id, usesAppleSignIn: true },
    plugins: [
      ...(config.plugins ?? []),
      "expo-apple-authentication",
      "expo-web-browser",
      ...(googleIosScheme ? [["@react-native-google-signin/google-signin", { iosUrlScheme: googleIosScheme }] as [string, { iosUrlScheme: string }]] : []),
    ],
    // Bump "version" in app.json for every native change; JS-only changes ship as EAS updates on the same version.
    runtimeVersion: { policy: "appVersion" },
    ...(projectId ? { updates: { url: `https://u.expo.dev/${projectId}`, checkAutomatically: "ON_LOAD", fallbackToCacheTimeout: 0 } } : {}),
    extra: { ...config.extra, appVariant: variant },
  };
};
