"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, Check, ExternalLink, Eye, FileDown, Loader2, Mail, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import {
    getOfferById,
    updateOfferStatus,
    deleteOffer,
    convertOfferToInvoice,
} from "@/lib/offerService";
import { displayUnitPrice, formatCurrency, normalizePriceMode } from "@/lib/currencyUtils";
import { formatDateGerman } from "@/lib/dateUtils";
import type { OfferWithDetails, OfferStatus } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
    Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const statusBadgeClass: Record<OfferStatus, string> = {
    draft: "bg-secondary text-secondary-foreground",
    sent: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    accepted: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    rejected: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
    expired: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    converted: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
};

type ConfirmKind = "convert" | "delete" | null;
type PdfAction = "preview" | "download" | "email";

/** Loads the offer PDF from the server (same letterhead as invoices). */
async function fetchOfferPdf(offerId: string, inline: boolean, fallbackError: string): Promise<Blob> {
    const res = await fetch(`/api/offers/${encodeURIComponent(offerId)}/pdf${inline ? "?inline=1" : ""}`, {
        credentials: "same-origin",
    });
    if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || fallbackError);
    }
    return res.blob();
}

function saveBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export default function OfferDetailPage() {
    const { id } = useParams<{ id: string }>();
    const router = useRouter();
    const { t } = useLanguage();

    const [offer, setOffer] = useState<OfferWithDetails | null>(null);
    const [loading, setLoading] = useState(true);
    const [converting, setConverting] = useState(false);
    const [confirm, setConfirm] = useState<ConfirmKind>(null);
    const [pdfBusy, setPdfBusy] = useState<PdfAction | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    useEffect(() => {
        void loadOffer();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    const loadOffer = async () => {
        setLoading(true);
        try {
            const data = await getOfferById(id);
            setOffer(data);
        } catch {
            toast.error(t("offers.loadError"));
        } finally {
            setLoading(false);
        }
    };

    const handleStatusUpdate = async (status: OfferStatus) => {
        if (!offer) return;
        try {
            await updateOfferStatus(offer.id!, status);
            setOffer({ ...offer, status });
            toast.success(t("offers.statusUpdated"));
        } catch {
            toast.error(t("offers.updateError"));
        }
    };

    const handleConvert = async () => {
        if (!offer) return;
        setConverting(true);
        try {
            const invoiceId = await convertOfferToInvoice(offer.id!);
            toast.success(t("offers.converted"));
            router.push(`/dashboard/invoices/${invoiceId}`);
        } catch {
            toast.error(t("offers.convertError"));
        } finally {
            setConverting(false);
        }
    };

    const handleDelete = async () => {
        if (!offer) return;
        try {
            await deleteOffer(offer.id!);
            toast.success(t("offers.deleted"));
            router.push("/dashboard/offers");
        } catch {
            toast.error(t("offers.deleteError"));
        }
    };

    const pdfFilename = (number: string) => `Angebot-${number.replace(/[\\/:*?"<>|]+/g, "_")}.pdf`;

    const runPdfAction = async (action: PdfAction) => {
        if (!offer?.id) return;
        setPdfBusy(action);
        try {
            const blob = await fetchOfferPdf(offer.id, action === "preview", t("offerDetail.pdfError"));
            if (action === "preview") {
                setPreviewUrl(URL.createObjectURL(blob));
                return;
            }
            saveBlob(blob, pdfFilename(offer.offer_number));
            if (action === "email") {
                // mailto cannot attach files, so the PDF is downloaded first.
                const email = offer.client?.email;
                if (!email) {
                    toast.warning(t("offerDetail.noEmail"));
                    return;
                }
                const subject = `${t("offerDetail.emailSubject")} ${offer.offer_number}`;
                const body = [
                    t("offerDetail.emailGreeting"),
                    "",
                    t("offerDetail.emailBody").replace("{number}", offer.offer_number),
                    ...(offer.valid_until
                        ? [t("offerDetail.emailValidUntil").replace("{date}", formatDateGerman(offer.valid_until))]
                        : []),
                    "",
                    t("offerDetail.emailClosing"),
                ].join("\n");
                window.open(`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`, "_blank");
                toast.info(t("offerDetail.emailAttachHint"));
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : t("offerDetail.pdfError"));
        } finally {
            setPdfBusy(null);
        }
    };

    const closePreview = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
    };

    if (loading) {
        return (
            <Card>
                <CardContent className="flex flex-col gap-3">
                    <Skeleton className="h-6 w-48" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-2/3" />
                </CardContent>
            </Card>
        );
    }
    if (!offer) {
        return (
            <Card>
                <CardContent>
                    <p className="text-sm text-muted-foreground">{t("offers.loadError")}</p>
                </CardContent>
            </Card>
        );
    }

    const canConvert = offer.status === "accepted" || offer.status === "sent";

    const facts: Array<{ label: string; value: React.ReactNode; span?: boolean }> = [
        { label: t("offers.client"), value: offer.client?.name || "—" },
        { label: t("offers.date"), value: offer.issue_date },
        { label: t("offers.validUntil"), value: offer.valid_until || "—" },
        ...(offer.purchase_order_ref ? [{ label: "Referenz", value: offer.purchase_order_ref }] : []),
        ...(offer.payment_terms ? [{ label: t("offerCreate.paymentTerms"), value: offer.payment_terms, span: true }] : []),
        ...(offer.notes ? [{ label: t("offerCreate.notes"), value: offer.notes, span: true }] : []),
    ];

    return (
        <div className="flex flex-col gap-4">
            <div>
                <Button type="button" variant="outline" onClick={() => router.push("/dashboard/offers")}>
                    <ArrowLeft />
                    {t("offerDetail.backToOffers")}
                </Button>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
                <Card className="md:col-span-2">
                    <CardHeader className="gap-3">
                        <CardTitle className="flex flex-wrap items-center gap-2">
                            <span>{offer.offer_number}</span>
                            <Badge className={statusBadgeClass[offer.status]}>
                                {t(`status.${offer.status}`) || offer.status}
                            </Badge>
                        </CardTitle>
                        <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="outline" size="sm" disabled={pdfBusy !== null} onClick={() => void runPdfAction("preview")}>
                                {pdfBusy === "preview" ? <Loader2 className="animate-spin" /> : <Eye />}
                                {t("offerDetail.preview")}
                            </Button>
                            <Button type="button" variant="outline" size="sm" disabled={pdfBusy !== null} onClick={() => void runPdfAction("download")}>
                                {pdfBusy === "download" ? <Loader2 className="animate-spin" /> : <FileDown />}
                                {t("offerDetail.downloadPdf")}
                            </Button>
                            <Button type="button" variant="outline" size="sm" disabled={pdfBusy !== null} onClick={() => void runPdfAction("email")}>
                                {pdfBusy === "email" ? <Loader2 className="animate-spin" /> : <Mail />}
                                {t("offerDetail.sendEmail")}
                            </Button>
                            {offer.status === "draft" && (
                                <Button type="button" variant="outline" size="sm" onClick={() => void handleStatusUpdate("sent")}>
                                    <Send />
                                    {t("offers.markSent")}
                                </Button>
                            )}
                            {(offer.status === "sent" || offer.status === "draft") && (
                                <Button type="button" variant="outline" size="sm" onClick={() => void handleStatusUpdate("accepted")}>
                                    <Check />
                                    {t("offers.markAccepted")}
                                </Button>
                            )}
                            {offer.status === "sent" && (
                                <Button type="button" variant="destructive" size="sm" onClick={() => void handleStatusUpdate("rejected")}>
                                    <X />
                                    {t("offers.markRejected")}
                                </Button>
                            )}
                            {canConvert && (
                                <Button type="button" size="sm" disabled={converting} onClick={() => setConfirm("convert")}>
                                    {converting ? <Loader2 className="animate-spin" /> : <ArrowLeftRight />}
                                    {t("offers.convertToInvoice")}
                                </Button>
                            )}
                            <Button type="button" variant="destructive" size="icon-sm" onClick={() => setConfirm("delete")} aria-label={t("offers.delete")}>
                                <Trash2 />
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                        <dl className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2">
                            {facts.map((fact) => (
                                <div key={fact.label} className={`flex flex-col gap-1 bg-card px-3 py-2.5 ${fact.span ? "sm:col-span-2" : ""}`}>
                                    <dt className="text-xs text-muted-foreground">{fact.label}</dt>
                                    <dd className="text-sm">{fact.value}</dd>
                                </div>
                            ))}
                        </dl>

                        <div className="flex items-center gap-3">
                            <Separator className="flex-1" />
                            <span className="text-sm font-medium text-muted-foreground">{t("offerDetail.positions")}</span>
                            <Separator className="flex-1" />
                        </div>

                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>{t("invoiceCreate.description")}</TableHead>
                                        <TableHead className="w-[90px] text-right">{t("invoiceCreate.quantity")}</TableHead>
                                        <TableHead className="w-[120px] text-right">{offer.price_mode === "gross" ? t("invoiceCreate.unitPriceGross") : t("invoiceCreate.unitPrice")}</TableHead>
                                        <TableHead className="w-[80px] text-right">MwSt.</TableHead>
                                        <TableHead className="w-[120px] text-right">{t("invoiceCreate.lineTotal")}</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {(offer.items ?? []).map((item) => (
                                        <TableRow key={item.id}>
                                            <TableCell>{item.description}</TableCell>
                                            <TableCell className="text-right">{item.quantity}</TableCell>
                                            <TableCell className="text-right">{formatCurrency(displayUnitPrice(item.price, item.tax_rate_percent, normalizePriceMode(offer.price_mode)))}</TableCell>
                                            <TableCell className="text-right">{item.tax_rate_percent}%</TableCell>
                                            <TableCell className="text-right">{formatCurrency(item.total)}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>

                        <div className="flex flex-col items-end gap-1 text-sm">
                            <span>{t("invoiceCreate.subtotal")}: {formatCurrency(offer.subtotal)}</span>
                            <span>MwSt.: {formatCurrency(offer.total_vat)}</span>
                            <span className="text-base font-semibold">{t("invoiceCreate.total")}: {formatCurrency(offer.total_gross)}</span>
                        </div>
                    </CardContent>
                </Card>

                {offer.converted_invoice_id && (
                    <Card className="h-fit">
                        <CardContent className="flex flex-col gap-2">
                            <p className="text-sm text-muted-foreground">{t("status.converted")}</p>
                            <Button
                                type="button"
                                variant="link"
                                className="h-auto justify-start p-0"
                                onClick={() => router.push(`/dashboard/invoices/${offer.converted_invoice_id}`)}
                            >
                                {t("correction.viewDoc")}
                            </Button>
                        </CardContent>
                    </Card>
                )}
            </div>

            <Dialog open={previewUrl !== null} onOpenChange={(open) => { if (!open) closePreview(); }}>
                <DialogContent className="flex h-[calc(100dvh-2rem)] flex-col sm:max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>{t("offerDetail.title")} {offer.offer_number}</DialogTitle>
                        <DialogDescription className="flex flex-wrap items-center gap-3">
                            {offer.client?.name}
                            {previewUrl && (
                                <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                                    <ExternalLink className="size-3.5" />
                                    {t("offerDetail.openInTab")}
                                </a>
                            )}
                        </DialogDescription>
                    </DialogHeader>
                    {previewUrl && (
                        <iframe
                            src={previewUrl}
                            title={`${t("offerDetail.preview")} ${offer.offer_number}`}
                            className="min-h-0 w-full flex-1 rounded-md border border-border bg-muted"
                        />
                    )}
                </DialogContent>
            </Dialog>

            <AlertDialog open={confirm !== null} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {confirm === "convert" ? t("offerDetail.convertTitle") : t("offers.deleteConfirm")}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {confirm === "convert" ? t("offerDetail.convertDesc") : t("offers.deleteDesc")}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t("offers.cancel")}</AlertDialogCancel>
                        <AlertDialogAction
                            variant={confirm === "delete" ? "destructive" : "default"}
                            onClick={() => {
                                if (confirm === "convert") void handleConvert();
                                else void handleDelete();
                                setConfirm(null);
                            }}
                        >
                            {confirm === "convert" ? t("offerDetail.confirm") : t("offers.delete")}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
