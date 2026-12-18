import { useState } from "react";
import { KeyboardAvoidingView, Platform } from "react-native";
import { useCustomerAuth } from "../auth/CustomerAuthProvider";
import { safeApiFailure } from "../auth/customerSession";
import { googleFailureKey, type GoogleFailureKey } from "../auth/googleSignInErrors";
import { nativeGoogleReadiness } from "../auth/nativeGoogle";
import { appConfig } from "../config";
import { useI18n } from "../i18n/I18nProvider";
import { Body, Button, Card, Field, Notice, Row, Screen, Title, Toggle } from "../ui/components";
import { Preferences } from "../ui/Preferences";

/** Sign in with the existing GoPanda customer account (same backend sign-in as gopanda-mobile): e-mail or Google. */
export function SignInScreen() {
  const { login, loginGoogle, busy, warning } = useCustomerAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [failed, setFailed] = useState(false);
  const [googleError, setGoogleError] = useState<GoogleFailureKey | null>(null);
  const [pending, setPending] = useState<"email" | "google" | null>(null);
  const configured = Boolean(appConfig.apiBaseUrl) && appConfig.hasPublicKey;
  const googleReadiness = nativeGoogleReadiness();

  const submit = async () => {
    setFailed(false);
    setGoogleError(null);
    setPending("email");
    try {
      await login(email, password, remember);
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  };

  const google = async () => {
    setFailed(false);
    setGoogleError(null);
    if (googleReadiness !== "ready") {
      setGoogleError(googleFailureKey(googleReadiness));
      return;
    }
    setPending("google");
    try {
      await loginGoogle(remember);
    } catch (error) {
      setGoogleError(googleFailureKey(safeApiFailure(error).code));
    } finally {
      setPending(null);
    }
  };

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
          <Field label={t("signin.email")} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" />
          <Field label={t("signin.password")} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" />
          <Toggle label={t("signin.remember")} value={remember} onChange={setRemember} />
          {failed || warning === "customer_session_expired" ? <Notice tone="danger" text={t("signin.failed")} /> : null}
          <Button title={t("signin.submit")} onPress={submit} busy={busy && pending === "email"} disabled={busy || !configured || !email.trim() || !password} />
          {googleReadiness !== "google_not_configured" ? (
            <>
              <Body muted style={{ textAlign: "center" }}>{t("signin.or")}</Body>
              {googleError ? <Notice tone="danger" text={t(googleError)} /> : null}
              <Button kind="secondary" title={t("signin.google")} onPress={google} busy={busy && pending === "google"} disabled={busy || !appConfig.apiBaseUrl} />
            </>
          ) : null}
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}
