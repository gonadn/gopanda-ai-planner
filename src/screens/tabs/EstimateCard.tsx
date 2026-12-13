import type { Estimate } from "../../api/types";
import { useI18n } from "../../i18n/I18nProvider";
import { estimateView } from "../../planner/present";
import { Badge, Body, Card, Heading, Row } from "../../ui/components";

/** Always labelled "veiledende" (indicative); no data → no price, with the reason. */
export function EstimateCard({ estimate }: { estimate: Estimate | null }) {
  const { t, locale } = useI18n();
  const v = estimateView(estimate, locale);
  if (!v) return null;
  return (
    <Card>
      <Row style={{ justifyContent: "space-between" }}>
        <Heading>{t("estimate.title")}</Heading>
        <Badge text={`${t("estimate.uncertainty")}: ${t(`uncertainty.${v.uncertainty}`)}`} tone={v.uncertainty === "LOW" ? "ok" : "warn"} />
      </Row>
      <Body muted>{t("estimate.indicative")}</Body>
      {v.hasPrice ? <Heading>{v.totalText}</Heading> : <Body>{t("estimate.noData")}</Body>}
      {v.lines.map((l) => (
        <Body key={l.serviceCode}>{`${l.serviceCode}: ${l.text}${l.basis ? ` (${l.basis})` : ""}`}</Body>
      ))}
      {v.missingData.length ? <Body muted>{`${t("estimate.missing")}: ${v.missingData.join(", ")}`}</Body> : null}
      {v.assumptions.length ? <Body muted>{`${t("estimate.assumptions")}: ${v.assumptions.join("; ")}`}</Body> : null}
    </Card>
  );
}
