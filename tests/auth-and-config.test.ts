import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import appJson from "../app.json";
import eas from "../eas.json";
import createConfig, { EAS_OWNER, googleIosUrlScheme, resolveVariant, SLUG } from "../app.config";
import { normalizeCustomerSession, safeApiFailure, shouldRefresh } from "../src/auth/customerSession";
import { googleFailureKey } from "../src/auth/googleSignInErrors";
import { classifyRefreshFailure, createSingleFlight, refreshWithConflictRetry } from "../src/auth/refreshRecovery";

const configFor = (variant: string | undefined) => {
  const previous = process.env.APP_VARIANT;
  if (variant === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = variant;
  try {
    return createConfig({ config: appJson.expo, projectRoot: ".", staticConfigPath: null, packageJsonPath: null } as never);
  } finally {
    if (previous === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = previous;
  }
};

test("variants: names, bundle ids, schemes, slug, owner, runtime policy", () => {
  const expected = {
    development: ["GoPanda Vision DEV", "com.gopanda.aiplanner", "gopanda-ai-planner-dev"],
    preview: ["GoPanda Vision TEST", "com.gopanda.aiplanner.preview", "gopanda-ai-planner-test"],
    production: ["GoPanda Vision", "com.gopanda.aiplanner", "gopanda-ai-planner"],
  } as const;
  for (const [variant, [name, id, scheme]] of Object.entries(expected)) {
    const c = configFor(variant);
    assert.equal(c.name, name);
    assert.equal(c.android?.package, id);
    assert.equal(c.ios?.bundleIdentifier, id);
    assert.equal(c.scheme, scheme);
    assert.equal(c.slug, "gopanda-vision-app");
    assert.equal(c.owner, "gonadns-team");
    assert.equal(c.version, "1.0.0");
    assert.deepEqual(c.runtimeVersion, { policy: "appVersion" });
  }
  assert.equal(configFor(undefined).name, "GoPanda Vision DEV");
  assert.throws(() => resolveVariant("staging"), /APP_VARIANT/);
  assert.equal(SLUG, "gopanda-vision-app");
  assert.equal(EAS_OWNER, "gonadns-team");
});

test("EAS updates URL exists only when eas init has written a project id", () => {
  const projectId = (appJson.expo as { extra?: { eas?: { projectId?: string } } }).extra?.eas?.projectId;
  const updates = configFor("production").updates as { url?: string } | undefined;
  if (projectId) assert.equal(updates?.url, `https://u.expo.dev/${projectId}`);
  else assert.equal(updates, undefined);
  // the variant always comes from APP_VARIANT, never from a value stored in app.json
  assert.equal((configFor("production").extra as { appVariant?: string }).appVariant, "production");
});

test("eas.json: one profile per variant with its channel; no secret values", () => {
  for (const v of ["development", "preview", "production"] as const) {
    const p = (eas.build as Record<string, { channel: string; env: Record<string, string> }>)[v];
    assert.equal(p.channel, v);
    assert.deepEqual(p.env, { APP_VARIANT: v });
  }
  const example = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
  for (const line of example.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const [name, value] = line.split("=");
    if (name !== "APP_VARIANT") assert.equal(value, "", `${name} must have no value in .env.example`);
  }
});

test("iOS 17 deployment target, Norwegian camera text, both native module plugins", () => {
  const plugins = appJson.expo.plugins as unknown[];
  const props = plugins.find((p) => Array.isArray(p) && p[0] === "expo-build-properties") as [string, { ios: { deploymentTarget: string } }];
  assert.equal(props[1].ios.deploymentTarget, "17.0");
  assert.match(appJson.expo.ios.infoPlist.NSCameraUsageDescription, /kameraet/);
  assert.ok(plugins.includes("./modules/roomplan/app.plugin.js"));
  assert.ok(plugins.includes("./modules/arcore-room/app.plugin.js"));
  const gitignore = readFileSync(new URL("../.gitignore", import.meta.url), "utf8");
  assert.match(gitignore, /^\/android$/m);
  assert.match(gitignore, /^\/ios$/m);
});

test("customer session (copied from gopanda-mobile): normalise, refresh timing, safe failure codes", () => {
  const payload = Buffer.from(JSON.stringify({ exp: 2_000_000_000 })).toString("base64url");
  const s = normalizeCustomerSession({ session: { access_token: `h.${payload}.s`, refresh_token: "r" }, userId: "U1", data: { Email: "a@b.c", Fullname: "Test" } });
  assert.equal(s.userId, "U1");
  assert.equal(s.expiresAt, 2_000_000_000_000);
  assert.equal(shouldRefresh(s, s.refreshedAt + 1000), false);
  assert.equal(shouldRefresh(s, s.refreshedAt + 16 * 60_000), true);
  assert.throws(() => normalizeCustomerSession({}), /customer_session_invalid/);
  assert.throws(() => normalizeCustomerSession({ session: { access_token: "a", refresh_token: "b" }, userId: "U2" }, s), /identity_changed/);
  assert.deepEqual(safeApiFailure({ response: { status: 401, data: { code: "bad token!" } } }), { status: 401, code: "customer_request_failed" });
});

test("refresh recovery: 401 signs out, 409 retries once, single flight shares the promise", async () => {
  assert.equal(classifyRefreshFailure({ response: { status: 401 } }), "signout");
  assert.equal(classifyRefreshFailure({ response: { status: 409 } }), "conflict");
  assert.equal(classifyRefreshFailure({}), "transient");
  let n = 0;
  const r = await refreshWithConflictRetry({
    initial: "a",
    attempt: async (s) => { n++; if (n === 1) throw { response: { status: 409 } }; return `ok:${s}`; },
    readLatest: () => "b",
    sleep: async () => undefined,
  });
  assert.deepEqual(r, { result: "ok:b", used: "b" });
  const flight = createSingleFlight<number>();
  const p1 = flight.run(async () => 1);
  const p2 = flight.run(async () => 2);
  assert.equal(p1, p2);
  assert.equal(await p2, 1);
});

test("Google sign-in: iOS URL scheme from the client ID, plugin only when it is set, safe error texts", () => {
  assert.equal(googleIosUrlScheme("123-abc.apps.googleusercontent.com"), "com.googleusercontent.apps.123-abc");
  assert.equal(googleIosUrlScheme(" 123-abc.apps.googleusercontent.com "), "com.googleusercontent.apps.123-abc");
  assert.equal(googleIosUrlScheme(undefined), undefined);
  assert.equal(googleIosUrlScheme(""), undefined);
  assert.equal(googleIosUrlScheme(".apps.googleusercontent.com"), undefined);
  assert.equal(googleIosUrlScheme("not-a-client-id"), undefined);

  const previous = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const googlePlugin = (c: ReturnType<typeof configFor>) =>
    (c.plugins ?? []).find((p) => Array.isArray(p) && p[0] === "@react-native-google-signin/google-signin");
  try {
    delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    assert.equal(googlePlugin(configFor("preview")), undefined);
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = "123-abc.apps.googleusercontent.com";
    const c = configFor("preview");
    assert.deepEqual(googlePlugin(c), ["@react-native-google-signin/google-signin", { iosUrlScheme: "com.googleusercontent.apps.123-abc" }]);
    // The app.json plugins stay, and the variant's own scheme is unchanged.
    assert.ok(c.plugins?.includes("./modules/roomplan/app.plugin.js"));
    assert.equal(c.scheme, "gopanda-ai-planner-test");
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    else process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = previous;
  }

  assert.equal(googleFailureKey("not_registered"), "signin.google.notRegistered");
  assert.equal(googleFailureKey("account_restricted"), "signin.google.notAllowed");
  assert.equal(googleFailureKey("google_not_configured"), "signin.google.unavailable");
  assert.equal(googleFailureKey("development_build_required"), "signin.google.devBuild");
  assert.equal(googleFailureKey("native_google_signin_failed"), "signin.google.failed");
  assert.equal(googleFailureKey("customer_request_failed"), "signin.google.failed");
  assert.equal(googleFailureKey("constructor"), "signin.google.failed");
});
