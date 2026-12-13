import * as Crypto from "expo-crypto";
import { useRef, useState } from "react";
import type { Standard } from "../api/types";
import { useI18n } from "../i18n/I18nProvider";
import { errorKey } from "../planner/errors";
import { validateNewProject, type NewProjectInput } from "../planner/forms";
import { usePlanner } from "../state/PlannerProvider";
import { Button, Card, Field, Notice, Row, Screen, Segmented, Title, Body } from "../ui/components";

export function NewProjectScreen({ onCreated, onCancel }: { onCreated: (id: string) => void; onCancel: () => void }) {
  const { api } = usePlanner();
  const { t } = useI18n();
  const [form, setForm] = useState<NewProjectInput>({ title: "", description: "", postcode: "", budgetFrom: "", budgetTo: "", desiredStart: "", standard: "STANDARD" });
  const [errors, setErrors] = useState<Partial<Record<keyof NewProjectInput, string>>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // Same id for retries of this form: the server creates the project once.
  const clientRequestId = useRef(Crypto.randomUUID());
  const set = (k: keyof NewProjectInput) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    const r = validateNewProject(form);
    if (!r.ok) {
      setErrors(Object.fromEntries(Object.entries(r.errors).map(([k, v]) => [k, t(v!)])));
      return;
    }
    setErrors({});
    setBusy(true);
    setFailure(null);
    try {
      const project = await api.createProject({ ...r.fields, clientRequestId: clientRequestId.current });
      onCreated(project.id);
    } catch (e) {
      setFailure(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Title>{t("new.title")}</Title>
      <Card>
        <Field label={t("new.name")} placeholder={t("new.namePlaceholder")} value={form.title} onChangeText={set("title")} error={errors.title} />
        <Field label={t("new.description")} placeholder={t("new.descriptionPlaceholder")} value={form.description} onChangeText={set("description")} multiline />
        <Field label={t("new.postcode")} value={form.postcode} onChangeText={set("postcode")} keyboardType="number-pad" maxLength={4} error={errors.postcode} />
        <Row>
          <Field label={t("new.budgetFrom")} value={form.budgetFrom} onChangeText={set("budgetFrom")} keyboardType="number-pad" style={{ minWidth: 140 }} />
          <Field label={t("new.budgetTo")} value={form.budgetTo} onChangeText={set("budgetTo")} keyboardType="number-pad" error={errors.budgetTo} style={{ minWidth: 140 }} />
        </Row>
        <Field label={t("new.start")} value={form.desiredStart} onChangeText={set("desiredStart")} placeholder="2027-03-01" error={errors.desiredStart} />
        <Body muted>{t("new.standard")}</Body>
        <Segmented<Standard>
          value={form.standard}
          onChange={(standard) => setForm((f) => ({ ...f, standard }))}
          options={(["BASIC", "STANDARD", "PREMIUM"] as const).map((s) => ({ value: s, label: t(`standard.${s}`) }))}
        />
      </Card>
      {failure ? <Notice tone="danger" text={t(errorKey(failure))} /> : null}
      <Button title={t("new.create")} onPress={submit} busy={busy} />
      <Button kind="ghost" title={t("common.cancel")} onPress={onCancel} />
    </Screen>
  );
}
