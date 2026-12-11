"use client";

import { useState } from "react";
import { CheckCheck, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { patch, post } from "@/lib/termine/client";

interface Row {
    $id: string;
    status: string;
    endUtc: string;
    linkedInvoiceId?: string | null;
}

/** Past appointments still waiting to be closed or billed, with one-click actions. */
export function followUps(rows: Row[], nowMs = Date.now()) {
    return {
        toComplete: rows.filter((r) => r.status === "CONFIRMED" && Date.parse(r.endUtc) <= nowMs),
        toInvoice: rows.filter((r) => r.status === "COMPLETED" && !r.linkedInvoiceId),
    };
}

export default function FollowUpBar({ rows, onDone }: { rows: Row[]; onDone: () => void | Promise<void> }) {
    const { language } = useLanguage();
    const l = (de: string, en: string) => (language === "de" ? de : en);
    const [busy, setBusy] = useState<"complete" | "invoice" | null>(null);
    const { toComplete, toInvoice } = followUps(rows);
    if (toComplete.length === 0 && toInvoice.length === 0) return null;

    async function run(kind: "complete" | "invoice") {
        setBusy(kind);
        const list = kind === "complete" ? toComplete : toInvoice;
        let ok = 0;
        let failed = 0;
        for (const r of list) {
            try {
                if (kind === "complete") await patch(`/api/termine/appointments/${r.$id}`, { status: "COMPLETED" });
                else await post(`/api/termine/appointments/${r.$id}/invoice-draft`, {});
                ok++;
            } catch {
                failed++;
            }
        }
        if (ok)
            toast.success(
                kind === "complete"
                    ? l(`${ok} Termine als erledigt markiert.`, `${ok} appointments marked as done.`)
                    : l(`${ok} Rechnungsentwürfe erstellt. Sie finden sie unter Rechnungen.`, `${ok} draft invoices created. Find them under Invoices.`),
            );
        if (failed) toast.error(l(`${failed} konnten nicht verarbeitet werden.`, `${failed} could not be processed.`));
        setBusy(null);
        await onDone();
    }

    return (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-muted/40 px-4 py-3">
            <span className="text-sm font-medium">{l("Nachbereitung", "Follow-up")}</span>
            {toComplete.length > 0 && (
                <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => void run("complete")}>
                    {busy === "complete" ? <Loader2 className="animate-spin" /> : <CheckCheck />}
                    {l(`${toComplete.length} vergangene Termine als erledigt markieren`, `Mark ${toComplete.length} past appointments as done`)}
                </Button>
            )}
            {toInvoice.length > 0 && (
                <Button type="button" size="sm" disabled={busy !== null} onClick={() => void run("invoice")}>
                    {busy === "invoice" ? <Loader2 className="animate-spin" /> : <FileText />}
                    {l(`${toInvoice.length} Rechnungsentwürfe erstellen`, `Create ${toInvoice.length} draft invoices`)}
                </Button>
            )}
        </div>
    );
}
