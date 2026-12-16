import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  confirmPasswordReset, isWellFormedEmail, passwordResetFailureCode, requestPasswordReset, validateConfirmInput,
} from "../auth/passwordReset";
import { useI18n } from "../i18n/I18nProvider";
import type { StringKey } from "../i18n/strings";
import { Body, Button, Card, Field, Heading, Notice } from "../ui/components";

type Step = "email" | "code" | "done";
type Props = { visible: boolean; initialEmail: string; onClose: (result: { reset: boolean; email: string }) => void };

/** Customer password reset (same flow and API as gopanda-mobile's PasswordResetModal): e-mail → 8-digit code + new password. */
export function PasswordResetModal({ visible, initialEmail, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"request" | "confirm" | null>(null);
  const inFlight = useRef(false);
  // Bumped on open/close so late responses from a dismissed session are ignored.
  const generation = useRef(0);

  const reset = (nextEmail: string) => {
    generation.current += 1; inFlight.current = false;
    setStep("email"); setEmail(nextEmail); setCode(""); setPassword(""); setRepeat(""); setError(null); setPending(null);
  };

  useEffect(() => {
    if (visible) reset(initialEmail.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const close = () => {
    const result = { reset: step === "done", email: email.trim() };
    reset("");
    onClose(result);
  };

  const run = async (kind: "request" | "confirm", action: () => Promise<void>, onSuccess: () => void) => {
    if (inFlight.current) return;
    inFlight.current = true;
    const current = generation.current;
    setError(null); setPending(kind);
    try {
      await action();
      if (generation.current === current) onSuccess();
    } catch (failure) {
      if (generation.current === current) setError(passwordResetFailureCode(failure));
    } finally {
      if (generation.current === current) { inFlight.current = false; setPending(null); }
    }
  };

  const sendCode = () => {
    if (inFlight.current) return;
    if (!isWellFormedEmail(email)) { setError("invalid_request"); return; }
    void run("request", () => requestPasswordReset(email), () => { setCode(""); setStep("code"); });
  };

  const changePassword = () => {
    if (inFlight.current) return;
    const invalid = validateConfirmInput({ email, code, password, repeat });
    if (invalid) { setError(invalid); return; }
    void run("confirm", () => confirmPasswordReset(email, code, password), () => {
      setCode(""); setPassword(""); setRepeat(""); setStep("done");
    });
  };

  const busy = pending !== null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={s.backdrop}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={[s.scroll, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]} keyboardShouldPersistTaps="handled">
            <Card style={s.sheet}>
              <Heading>{t("reset.title")}</Heading>
              {error ? <Notice tone="danger" text={t(`reset.err.${error}` as StringKey)} /> : null}
              {step === "email" ? (
                <>
                  <Field label={t("signin.email")} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" keyboardType="email-address" editable={!busy} returnKeyType="send" onSubmitEditing={sendCode} />
                  <Button title={t("reset.sendCode")} onPress={sendCode} busy={pending === "request"} />
                </>
              ) : null}
              {step === "code" ? (
                <>
                  <Body>{t("reset.codeSent")}</Body>
                  <Field label={t("reset.code")} value={code} onChangeText={setCode} placeholder="12345678" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoCorrect={false} maxLength={20} editable={!busy} />
                  <Field label={t("reset.newPassword")} value={password} onChangeText={setPassword} secureTextEntry textContentType="newPassword" autoComplete="new-password" autoCapitalize="none" autoCorrect={false} editable={!busy} />
                  <Field label={t("reset.repeatPassword")} value={repeat} onChangeText={setRepeat} secureTextEntry textContentType="newPassword" autoComplete="new-password" autoCapitalize="none" autoCorrect={false} editable={!busy} returnKeyType="go" onSubmitEditing={changePassword} />
                  <Body muted>{t("reset.passwordRules")}</Body>
                  <Button title={t("reset.changePassword")} onPress={changePassword} busy={pending === "confirm"} />
                  <Button kind="ghost" title={t("reset.resendCode")} onPress={sendCode} disabled={busy} />
                </>
              ) : null}
              {step === "done" ? (
                <>
                  <Body>{t("reset.done")}</Body>
                  <Button title={t("reset.backToSignin")} onPress={close} />
                </>
              ) : null}
              {step !== "done" ? <Button kind="ghost" title={t("common.cancel")} onPress={close} /> : null}
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(20, 24, 43, 0.45)" },
  scroll: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 16 },
  sheet: { gap: 10 },
});
