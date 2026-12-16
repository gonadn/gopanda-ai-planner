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

// TODO(EAS): run `eas init` in this folder once. It creates @gonadns-team/gopanda-ai-planner and writes
// extra.eas.projectId into app.json; until then there are no EAS builds or updates for this app.
export const EAS_OWNER = "gonadns-team";
export const SLUG = "gopanda-ai-planner";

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

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = resolveVariant();
  const v = VARIANTS[variant];
  const projectId: string | undefined = config.extra?.eas?.projectId;
  // Google sign-in on iOS needs the reversed iOS client ID as a URL scheme (same Google project as gopanda-mobile).
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const iosGoogleScheme = iosClientId?.endsWith(".apps.googleusercontent.com")
    ? `com.googleusercontent.apps.${iosClientId.replace(".apps.googleusercontent.com", "")}` : undefined;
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
      ...(iosGoogleScheme ? [["@react-native-google-signin/google-signin", { iosUrlScheme: iosGoogleScheme }] as [string, object]] : []),
    ],
    // Bump "version" in app.json for every native change; JS-only changes ship as EAS updates on the same version.
    runtimeVersion: { policy: "appVersion" },
    ...(projectId ? { updates: { url: `https://u.expo.dev/${projectId}`, checkAutomatically: "ON_LOAD", fallbackToCacheTimeout: 0 } } : {}),
    extra: { ...config.extra, appVariant: variant },
  };
};
