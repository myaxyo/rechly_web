"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { formatCurrency } from "@/lib/currencyUtils";
import type { InvoiceSummary } from "@/lib/invoiceStatus";
import { cn } from "@/lib/utils";

export type InvoiceTileKey = "sent" | "overdue" | "paid" | "draft";

/**
 * Money overview: open, overdue, paid and drafts. Each tile is a button; the
 * invoice list uses it as a filter, the home page as a link into that list.
 */
export default function InvoiceSummaryTiles({
    summary,
    activeKey,
    onSelect,
}: {
    summary: InvoiceSummary;
    activeKey?: InvoiceTileKey | null;
    onSelect: (key: InvoiceTileKey) => void;
}) {
    const { t, language } = useLanguage();
    const money = (amount: number) => formatCurrency(amount, language);
    const count = (n: number) => (n === 1 ? t("invoices.countOne") : t("invoices.countMany")).replace("{0}", String(n));

    const tiles: { key: InvoiceTileKey; label: string; value: string; hint: string; valueClass?: string }[] = [
        { key: "sent", label: t("invoices.open"), value: money(summary.openAmount), hint: count(summary.openCount) },
        {
            key: "overdue",
            label: t("invoices.overdue"),
            value: money(summary.overdueAmount),
            hint: count(summary.overdueCount),
            valueClass: summary.overdueCount > 0 ? "text-destructive" : undefined,
        },
        { key: "paid", label: t("status.paid"), value: money(summary.paidAmount), hint: count(summary.paidCount) },
        { key: "draft", label: t("dashboard.drafts"), value: String(summary.draftCount), hint: t("invoices.draftsHint") },
    ];

    return (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {tiles.map((tile) => {
                const active = activeKey === tile.key;
                return (
                    <button
                        key={tile.key}
                        type="button"
                        aria-pressed={activeKey === undefined ? undefined : active}
                        onClick={() => onSelect(tile.key)}
                        className={cn(
                            "min-w-0 rounded-xl border bg-card px-4 py-3 text-left shadow-sm transition-colors hover:border-primary/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:px-5 sm:py-4",
                            active ? "border-primary ring-1 ring-primary" : "border-border",
                        )}
                    >
                        <span className="block text-sm text-muted-foreground">{tile.label}</span>
                        <span className={cn("mt-1 block truncate text-xl font-semibold tabular-nums sm:text-2xl", tile.valueClass)}>{tile.value}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{tile.hint}</span>
                    </button>
                );
            })}
        </div>
    );
}
