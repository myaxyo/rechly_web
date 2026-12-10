"use client";

import { CircleAlert, TrendingUp } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatCurrency } from "@/lib/currencyUtils";
import type { AnalyticsAnomaly, DashboardAnalytics, KPIInsight } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Params = Record<string, string | number> | undefined;

/** Replaces {name} placeholders; returns null when a value is missing so callers can fall back. */
function fill(template: string, params: Params, format: (key: string, value: string | number) => string): string | null {
    let missing = false;
    const text = template.replace(/\{(\w+)\}/g, (_, key: string) => {
        const value = params?.[key];
        if (value === undefined || value === "") {
            missing = true;
            return "";
        }
        return format(key, value);
    });
    return missing ? null : text;
}

/**
 * Forecast, key figures, late-payment risk and client segments. Rendered only
 * once there is enough invoice history for the numbers to mean something.
 */
export default function DashboardInsights({ analytics }: { analytics: DashboardAnalytics }) {
    const { t, language } = useLanguage();
    const number = (value: number) => new Intl.NumberFormat(language === "de" ? "de-DE" : "en-GB", { maximumFractionDigits: 1 }).format(value);
    const format = (key: string, value: string | number) =>
        typeof value === "number" ? (key === "amount" ? formatCurrency(value, language) : number(value)) : value;

    const insightTemplates: Record<string, string> = {
        top_client_concentration: t("analytics.kpiTopClients"),
        payment_cycle: t("analytics.kpiPaymentCycle"),
        collection_efficiency: t("analytics.kpiCollection"),
        analytics_unavailable: t("analytics.unavailable"),
    };
    const anomalyTemplates: Record<AnalyticsAnomaly["type"], string> = {
        amount_outlier: t("analytics.anomalyOutlier"),
        client_dropoff: t("analytics.anomalyDropoff"),
        duplicate_pattern: t("analytics.anomalyDuplicate"),
    };
    const segmentLabels: Record<string, string> = {
        champions: t("analytics.segmentChampions"),
        loyal: t("analytics.segmentLoyal"),
        at_risk: t("analytics.segmentAtRisk"),
        new: t("analytics.segmentNew"),
        needs_attention: t("analytics.segmentNeedsAttention"),
    };
    const riskLabels = {
        high: t("analytics.riskHigh"),
        medium: t("analytics.riskMedium"),
        low: t("analytics.riskLow"),
    };
    const riskClass = {
        high: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
        medium: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
        low: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
    };

    const insightText = (insight: KPIInsight) => {
        const template = insightTemplates[insight.key];
        return (template && fill(template, insight.params, format)) || insight.value;
    };
    const anomalyText = (anomaly: AnalyticsAnomaly) =>
        fill(anomalyTemplates[anomaly.type] ?? "", anomaly.params, format) || anomaly.message;

    // The overdue figure is left to the money tiles above: analytics also counts
    // unsent drafts as open, so its number would contradict them.
    const insights = (analytics.kpiInsights ?? []).filter((insight) => insight.key !== "overdue_exposure");
    const risks = (analytics.latePaymentRisk ?? []).filter((risk) => risk.riskLevel !== "low").slice(0, 5);
    const segments = analytics.customerSegments ?? [];
    const anomalies = (analytics.anomalies ?? []).slice(0, 3);
    const hasForecast = analytics.forecast.confidence > 0 && analytics.forecast.next90Days > 0;

    if (!hasForecast && insights.length === 0 && risks.length === 0 && segments.length === 0) return null;

    return (
        <section aria-labelledby="dashboard-insights-title" className="flex flex-col gap-3">
            <h2 id="dashboard-insights-title" className="text-base! font-semibold">{t("analytics.title")}</h2>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {(hasForecast || insights.length > 0) && (
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-base">
                                <TrendingUp className="size-4 text-muted-foreground" />
                                {t("analytics.forecast")}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            {hasForecast && (
                                <div>
                                    <dl className="grid grid-cols-2 gap-4">
                                        <div>
                                            <dt className="text-sm text-muted-foreground">{t("analytics.next30")}</dt>
                                            <dd className="text-xl font-semibold tabular-nums">{formatCurrency(analytics.forecast.next30Days, language)}</dd>
                                        </div>
                                        <div>
                                            <dt className="text-sm text-muted-foreground">{t("analytics.next90")}</dt>
                                            <dd className="text-xl font-semibold tabular-nums">{formatCurrency(analytics.forecast.next90Days, language)}</dd>
                                        </div>
                                    </dl>
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        {t("analytics.forecastNote").replace("{0}", number(analytics.forecast.confidence))}
                                    </p>
                                </div>
                            )}
                            {insights.length > 0 && (
                                <ul className="flex flex-col gap-2 text-sm">
                                    {insights.slice(0, 4).map((insight) => (
                                        <li key={insight.key} className="flex items-start gap-2">
                                            {insight.importance === "high" ? (
                                                <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-label={t("analytics.needsAttention")} />
                                            ) : (
                                                <span className="mt-2 ml-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                                            )}
                                            <span>{insightText(insight)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </CardContent>
                    </Card>
                )}

                {(risks.length > 0 || segments.length > 0) && (
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">{t("analytics.clients")}</CardTitle>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            {risks.length > 0 && (
                                <div>
                                    <h3 className="mb-2 text-xs! font-semibold! tracking-wide! text-muted-foreground uppercase">{t("analytics.risk")}</h3>
                                    <ul className="flex flex-col divide-y divide-border">
                                        {risks.map((risk) => (
                                            <li key={risk.clientId} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                                                <span className="min-w-0">
                                                    <span className="block truncate text-sm font-medium">{risk.clientName}</span>
                                                    <span className="block text-xs text-muted-foreground">
                                                        {t("analytics.riskDetail")
                                                            .replace("{rate}", number(risk.lateRate))
                                                            .replace("{days}", number(risk.averageDaysLate))}
                                                    </span>
                                                </span>
                                                <Badge className={riskClass[risk.riskLevel]}>{riskLabels[risk.riskLevel]}</Badge>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                            {segments.length > 0 && (
                                <div>
                                    <h3 className="mb-2 text-xs! font-semibold! tracking-wide! text-muted-foreground uppercase">{t("analytics.segments")}</h3>
                                    <ul className="flex flex-wrap gap-2">
                                        {Object.keys(segmentLabels).map((segment) => {
                                            const count = segments.filter((entry) => entry.segment === segment).length;
                                            if (count === 0) return null;
                                            return (
                                                <li key={segment} className="rounded-md border border-border bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground">
                                                    {segmentLabels[segment]} <strong className="ml-1 text-foreground">{count}</strong>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            )}
                            {anomalies.length > 0 && (
                                <div>
                                    <h3 className="mb-2 text-xs! font-semibold! tracking-wide! text-muted-foreground uppercase">{t("analytics.anomalies")}</h3>
                                    <ul className="flex flex-col gap-1.5 text-sm">
                                        {anomalies.map((anomaly, index) => (
                                            <li key={index} className="flex items-start gap-2">
                                                <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                                                <span>{anomalyText(anomaly)}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                )}
            </div>
        </section>
    );
}
