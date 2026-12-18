import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Constants from "expo-constants";
import * as AppleAuthentication from "expo-apple-authentication";
import * as WebBrowser from "expo-web-browser";
import { useCustomerAuth } from "../auth/CustomerAuthProvider";
import { safeApiFailure } from "../auth/customerSession";
import { nativeGoogleReadiness } from "../auth/nativeGoogle";
import { isAppleSignInAvailable } from "../auth/nativeApple";
import { useSignInSettings } from "../auth/signInSettings";
import { registrationUrl, signInButtons, socialErrorKey } from "../auth/socialSignInRules";
import { appConfig } from "../config";
import { useI18n } from "../i18n/I18nProvider";
import { STRINGS, type StringKey } from "../i18n/strings";
import type { Palette } from "../ui/theme";
import { useTheme, useThemedStyles } from "../ui/ThemeProvider";
import { Body, Button, Card, Field, Notice, Row, Screen, Title, Toggle } from "../ui/components";
import { Preferences } from "../ui/Preferences";
import { PasswordResetModal } from "./PasswordResetModal";

type Pending = "email" | "google" | "apple" | "vipps" | null;

/** A server / client code as a sign-in text; unknown codes get the generic failure. */
function errorKey(code: string): StringKey {
  const key = `signin.err.${code}`;
  return (key in STRINGS.nb ? key : "signin.err.customer_request_failed") as StringKey;
}

/**
 * Sign in with the existing GoPanda customer account, like gopanda-mobile: Vipps, Google and Apple for registered
 * customers, or e-mail and password (with password reset). Admin App settings → Customer app decides which show.
 */
export function SignInScreen() {
  const s = useThemedStyles(makeStyles);
  const auth = useCustomerAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [resetOpen, setResetOpen] = useState(false);
  // iOS only; Android uses Apple's web page (browser sign-in) when the admin switched Apple on.
  const [appleAvailable, setAppleAvailable] = useState(false);
  useEffect(() => { void isAppleSignInAvailable().then(setAppleAvailable); }, []);
  const googleReadiness = nativeGoogleReadiness();
  const buttons = signInButtons(useSignInSettings(), { appleNativeAvailable: appleAvailable, isAndroid: Platform.OS === "android" });
  const configured = Boolean(appConfig.apiBaseUrl) && appConfig.hasPublicKey;
  const variant = String(Constants.expoConfig?.extra?.appVariant ?? "development");

  const run = async (kind: Exclude<Pending, null>, action: () => Promise<unknown>, onError: (failure: unknown) => void) => {
    if (auth.busy) return;
    setError(null);
    setPending(kind);
    try { await action(); }
    catch (failure) { onError(failure); }
    finally { setPending(null); }
  };
  const socialFailure = (failure: unknown) => setError(socialErrorKey(safeApiFailure(failure).code));

  const emailLogin = () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim()) || !password) return;
    void run("email", async () => { await auth.login(email.trim(), password, remember); setPassword(""); }, (failure) => {
      const safe = safeApiFailure(failure);
      setError(safe.status === 401 ? "invalid_credentials" : safe.code);
    });
  };
  const googleLogin = () => {
    if (googleReadiness !== "ready") { setError(googleReadiness); return; }
    void run("google", () => auth.loginGoogle(remember), socialFailure);
  };
  const appleLogin = () => void run("apple", () => auth.loginApple(remember), socialFailure);
  const browserLogin = (provider: "vipps" | "apple") => void run(provider, () => auth.loginBrowser(provider, remember), socialFailure);

  const notice = error ?? (auth.warning === "customer_session_expired" ? "invalid_credentials" : null);
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen>
        <Row style={{ justifyContent: "space-between" }}>
          <Title>{t("appName")}</Title>
          <Preferences />
        </Row>
        <Body muted>{t("signin.lead")}</Body>
        {!configured ? <Notice tone="danger" text={t("signin.notConfigured")} /> : null}
        <Card>
          {notice ? <Notice tone="danger" text={t(errorKey(notice))} /> : null}
          {error === "social_not_registered" ? (
            <Pressable onPress={() => void WebBrowser.openBrowserAsync(registrationUrl(variant, process.env.EXPO_PUBLIC_WEB_URL))} accessibilityRole="link">
              <Text style={s.link}>{t("signin.createAccount")}</Text>
            </Pressable>
          ) : null}
          {buttons.vipps ? (
            <SocialButton title={t("signin.vipps")} onPress={() => browserLogin("vipps")} busy={pending === "vipps"} disabled={auth.busy || !configured} vipps />
          ) : null}
          {buttons.google ? (
            <SocialButton title={t("signin.google")} onPress={googleLogin} busy={pending === "google"} disabled={auth.busy || !configured} />
          ) : null}
          {buttons.google && googleReadiness !== "ready" ? <Body muted style={s.hint}>{t(errorKey(googleReadiness))}</Body> : null}
          {buttons.apple === "browser" ? (
            <SocialButton title={t("signin.apple")} onPress={() => browserLogin("apple")} busy={pending === "apple"} disabled={auth.busy || !configured} />
          ) : null}
          {buttons.apple === "native" ? (
            <View style={[s.apple, (auth.busy || !configured) && s.disabled]} pointerEvents={auth.busy || !configured ? "none" : "auto"}>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={10}
                style={s.appleInner}
                onPress={appleLogin}
              />
              {pending === "apple" ? <ActivityIndicator style={s.appleSpinner} color="#fff" /> : null}
            </View>
          ) : null}
          {buttons.password ? (
            <>
              {buttons.vipps || buttons.google || buttons.apple ? (
                <View style={s.dividerRow}><View style={s.divider} /><Text style={s.dividerText}>{t("signin.divider")}</Text><View style={s.divider} /></View>
              ) : null}
              <Field label={t("signin.email")} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" editable={!auth.busy} returnKeyType="next" />
              <Field label={t("signin.password")} value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} autoComplete="current-password" textContentType="password" editable={!auth.busy} returnKeyType="go" onSubmitEditing={emailLogin} />
              <View style={s.linkRow}>
                <Pressable onPress={() => setShowPassword((v) => !v)} accessibilityRole="button"><Text style={s.link}>{t(showPassword ? "signin.hidePassword" : "signin.showPassword")}</Text></Pressable>
                <Pressable onPress={() => { setError(null); setResetOpen(true); }} disabled={auth.busy} accessibilityRole="button"><Text style={s.link}>{t("signin.forgotPassword")}</Text></Pressable>
              </View>
            </>
          ) : null}
          <Toggle label={t("signin.remember")} value={remember} onChange={setRemember} />
          {buttons.password ? (
            <Button title={t("signin.submit")} onPress={emailLogin} busy={pending === "email"} disabled={!configured || auth.busy || !email.trim() || !password} />
          ) : null}
        </Card>
      </Screen>
      <PasswordResetModal visible={resetOpen} initialEmail={email} onClose={(result) => {
        setResetOpen(false);
        if (result.reset) { setPassword(""); setError(null); if (result.email) setEmail(result.email); }
      }} />
    </KeyboardAvoidingView>
  );
}

function SocialButton({ title, onPress, busy, disabled, vipps }: { title: string; onPress: () => void; busy: boolean; disabled: boolean; vipps?: boolean }) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={({ pressed }) => [s.social, vipps && s.vipps, disabled && s.disabled, pressed && s.pressed]}>
      <Text style={[s.socialText, vipps && s.vippsText]}>{title}</Text>
      {busy ? <ActivityIndicator color={vipps ? "#fff" : colors.brand} /> : null}
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    social: { minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
    socialText: { fontSize: 15, fontWeight: "600", color: c.text },
    vipps: { backgroundColor: "#ff5b24", borderColor: "#ff5b24" },
    vippsText: { color: "#fff" },
    apple: { height: 46, justifyContent: "center" },
    appleInner: { width: "100%", height: 46 },
    appleSpinner: { position: "absolute", right: 16 },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.8 },
    hint: { fontSize: 13 },
    dividerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 4 },
    divider: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: c.border },
    dividerText: { color: c.muted, fontSize: 13 },
    linkRow: { flexDirection: "row", justifyContent: "space-between" },
    link: { color: c.brand, fontSize: 14, fontWeight: "600", paddingVertical: 4 },
  });
