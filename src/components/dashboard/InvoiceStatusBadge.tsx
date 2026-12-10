"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { invoiceDisplayStatus, type InvoiceDisplayStatus } from "@/lib/invoiceStatus";
import type { Invoice } from "@/types";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const badgeClass: Record<InvoiceDisplayStatus, string> = {
    draft: "border-border bg-secondary text-secondary-foreground",
    sent: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
    overdue: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
    paid: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
    cancelled: "border-border bg-transparent text-muted-foreground",
};

/** Status pill for an invoice. Sent invoices past their due date read "overdue". */
export default function InvoiceStatusBadge({
    invoice,
    className,
}: {
    invoice: Pick<Invoice, "status" | "due_date" | "correction_type">;
    className?: string;
}) {
    const { t } = useLanguage();
    const status = invoiceDisplayStatus(invoice);
    const labels: Record<InvoiceDisplayStatus, string> = {
        draft: t("status.draft"),
        sent: t("status.sent"),
        overdue: t("invoices.overdue"),
        paid: t("status.paid"),
        cancelled: t("status.cancelled"),
    };
    return <Badge className={cn(badgeClass[status], className)}>{labels[status]}</Badge>;
}
