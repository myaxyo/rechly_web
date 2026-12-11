"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Circle, Loader2, Rocket, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { get, patch, post } from "@/lib/termine/client";
import { cn } from "@/lib/utils";

interface Health {
    mailConfigured: boolean;
    retryAuthConfigured: boolean;
    pending: number;
    failed: number;
    published: boolean;
    hasServices: boolean;
    hasHours: boolean;
}

/** Setup steps until the booking page is live, plus delivery problems that need attention. */
export default function BookingHealth({ onPublished }: { onPublished?: () => void | Promise<void> }) {
    const { language } = useLanguage();
    const l = (de: string, en: string) => (language === "de" ? de : en);
    const [health, setHealth] = useState<Health | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const load = useCallback(async () => {
        setBusy(true);
        try {
            setHealth(await get<Health>("/api/termine/health"));
            setError("");
        } catch (e) {
            setError(e instanceof Error ? e.message : "Status unavailable");
        } finally {
            setBusy(false);
        }
    }, []);
    useEffect(() => {
        void load();
    }, [load]);

    async function publish() {
        setPublishing(true);
        try {
            await patch("/api/termine/settings", { enabled: true, published: true });
            toast.success(l("Ihre Buchungsseite ist jetzt online.", "Your booking page is now live."));
            await load();
            await onPublished?.();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : l("Veröffentlichen fehlgeschlagen.", "Publishing failed."));
        } finally {
            setPublishing(false);
        }
    }

    async function retry() {
        setBusy(true);
        try {
            await post("/api/termine/health", {});
            await load();
        } catch (e) {
            setError(e instanceof Error ? e.message : "Retry failed");
        } finally {
            setBusy(false);
        }
    }

    if (!health) {
        return error ? (
            <Alert className="mb-4" variant="destructive">
                <TriangleAlert />
                <AlertTitle>{error}</AlertTitle>
            </Alert>
        ) : null;
    }

    const ready = health.hasServices && health.hasHours;
    const steps = [
        {
            done: health.hasServices,
            title: l("Buchbare Leistung anlegen", "Add a bookable service"),
            hint: l("Was Kunden buchen können, mit Dauer und Preis.", "What customers can book, with duration and price."),
            href: "/dashboard/products?tab=services",
            cta: l("Leistung anlegen", "Add service"),
        },
        {
            done: health.hasHours,
            title: l("Öffnungszeiten eintragen", "Set opening hours"),
            hint: l("Nur in diesen Zeiten werden Termine angeboten.", "Appointments are only offered within these hours."),
            href: "/dashboard/termine/buchungen?tab=availability",
            cta: l("Öffnungszeiten", "Opening hours"),
        },
    ];

    const deliveryIssues: string[] = [];
    if (!health.mailConfigured)
        deliveryIssues.push(
            l(
                "E-Mail-Versand ist auf dieser Installation nicht eingerichtet: Kunden erhalten keine Bestätigungen oder Erinnerungen, sondern nur den Link auf der Bestätigungsseite.",
                "Email delivery is not configured on this installation: customers get no confirmations or reminders, only the link on the confirmation page.",
            ),
        );
    else if (!health.retryAuthConfigured)
        deliveryIssues.push(
            l(
                "Erinnerungen und erneute Zustellversuche brauchen den geplanten Serverauftrag (CLEANUP_API_SECRET). Bitte den Betreiber fragen.",
                "Reminders and delivery retries need the scheduled server job (CLEANUP_API_SECRET). Ask the operator.",
            ),
        );
    if (health.failed)
        deliveryIssues.push(
            l(
                `${health.failed} E-Mails konnten nach mehreren Versuchen nicht zugestellt werden.`,
                `${health.failed} emails could not be delivered after several attempts.`,
            ),
        );

    return (
        <div className="mb-4 flex flex-col gap-3">
            {!health.published && (
                <Card className="border-primary/30">
                    <CardHeader>
                        <CardTitle className="text-base">{l("In drei Schritten online buchbar", "Bookable online in three steps")}</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <ol className="flex flex-col gap-3">
                            {steps.map((step) => (
                                <li key={step.title} className="flex flex-wrap items-center gap-3">
                                    {step.done ? (
                                        <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-label={l("Erledigt", "Done")} />
                                    ) : (
                                        <Circle className="size-5 shrink-0 text-muted-foreground" aria-label={l("Offen", "Open")} />
                                    )}
                                    <div className="min-w-0 flex-1 basis-56">
                                        <p className={cn("font-medium", step.done && "text-muted-foreground line-through")}>{step.title}</p>
                                        {!step.done && <p className="text-sm text-muted-foreground">{step.hint}</p>}
                                    </div>
                                    {!step.done && (
                                        <Button asChild size="sm" variant="outline">
                                            <Link href={step.href}>{step.cta}</Link>
                                        </Button>
                                    )}
                                </li>
                            ))}
                            <li className="flex flex-wrap items-center gap-3">
                                <Circle className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                <div className="min-w-0 flex-1 basis-56">
                                    <p className="font-medium">{l("Buchungsseite veröffentlichen", "Publish the booking page")}</p>
                                    <p className="text-sm text-muted-foreground">
                                        {ready
                                            ? l("Alles bereit. Danach können Kunden online buchen.", "All set. Customers can book online afterwards.")
                                            : l("Möglich, sobald Leistung und Öffnungszeiten stehen.", "Possible once a service and opening hours exist.")}
                                    </p>
                                </div>
                                <Button size="sm" disabled={!ready || publishing} onClick={() => void publish()}>
                                    {publishing ? <Loader2 className="animate-spin" /> : <Rocket />}
                                    {l("Jetzt veröffentlichen", "Publish now")}
                                </Button>
                            </li>
                        </ol>
                    </CardContent>
                </Card>
            )}
            {health.published && !ready && (
                <Alert>
                    <TriangleAlert />
                    <AlertTitle>{l("Ihre Seite ist online, zeigt aber keine freien Termine", "Your page is live but shows no free times")}</AlertTitle>
                    <AlertDescription>
                        {!health.hasServices
                            ? l("Es gibt keine öffentlich buchbare Leistung.", "There is no publicly bookable service.")
                            : l("Es sind keine Öffnungszeiten eingetragen.", "No opening hours are set.")}
                    </AlertDescription>
                </Alert>
            )}
            {deliveryIssues.length > 0 && (
                <Alert>
                    <TriangleAlert />
                    <AlertTitle>{l("E-Mail-Benachrichtigungen", "Email notifications")}</AlertTitle>
                    <AlertDescription>
                        <div className="flex w-full flex-col gap-2">
                            {deliveryIssues.map((issue) => (
                                <div key={issue}>{issue}</div>
                            ))}
                            {health.pending > 0 && (
                                <div>{l(`${health.pending} E-Mails warten auf Versand.`, `${health.pending} emails waiting to be sent.`)}</div>
                            )}
                            {!!health.failed && (
                                <div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={busy || !health.mailConfigured || !health.retryAuthConfigured}
                                        onClick={() => void retry()}
                                    >
                                        {busy && <Loader2 className="animate-spin" />}
                                        {l("Fehlgeschlagene erneut senden (max. 20)", "Resend failed emails (up to 20)")}
                                    </Button>
                                </div>
                            )}
                        </div>
                    </AlertDescription>
                </Alert>
            )}
        </div>
    );
}
