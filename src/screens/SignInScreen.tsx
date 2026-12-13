import { useState } from "react";
import { KeyboardAvoidingView, Platform } from "react-native";
import { useCustomerAuth } from "../auth/CustomerAuthProvider";
import { appConfig } from "../config";
import { useI18n } from "../i18n/I18nProvider";
import { Body, Button, Card, Field, Notice, Screen, Title, Toggle } from "../ui/components";

/** Sign in with the existing GoPanda customer account (same backend sign-in as gopanda-mobile). */
export function SignInScreen() {
  const { login, busy, warning } = useCustomerAuth();
  const { t, locale, setLocale } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [failed, setFailed] = useState(false);
  const configured = Boolean(appConfig.apiBaseUrl) && appConfig.hasPublicKey;

  const submit = async () => {
    setFailed(false);
    try {
      await login(email, password, remember);
    } catch {
      setFailed(true);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen>
        <Title>{t("appName")}</Title>
        <Body muted>{t("signin.lead")}</Body>
        {!configured ? <Notice tone="danger" text={t("signin.notConfigured")} /> : null}
        <Card>
          <Field label={t("signin.email")} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" />
          <Field label={t("signin.password")} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" />
          <Toggle label={t("signin.remember")} value={remember} onChange={setRemember} />
          {failed || warning === "customer_session_expired" ? <Notice tone="danger" text={t("signin.failed")} /> : null}
          <Button title={t("signin.submit")} onPress={submit} busy={busy} disabled={!configured || !email.trim() || !password} />
        </Card>
        <Button kind="ghost" title={t("lang.switch")} onPress={() => setLocale(locale === "nb" ? "en" : "nb")} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
