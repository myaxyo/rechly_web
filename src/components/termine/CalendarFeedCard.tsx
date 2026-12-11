"use client";

import { useEffect, useState } from "react";
import { CalendarSync, Check, Copy, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { del, get, post } from "@/lib/termine/client";

/** Subscribe to all bookings in Google, Apple or Outlook calendar. */
export default function CalendarFeedCard() {
    const { language } = useLanguage();
    const l = (de: string, en: string) => (language === "de" ? de : en);
    const [active, setActive] = useState<boolean | null>(null);
    const [url, setUrl] = useState("");
    const [busy, setBusy] = useState(false);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        get<{ active: boolean }>("/api/termine/feed")
            .then((r) => setActive(r.active))
            .catch(() => setActive(false));
    }, []);

    async function create() {
        setBusy(true);
        try {
            const res = await post<{ url: string }>("/api/termine/feed", {});
            setUrl(res.url);
            setActive(true);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : l("Link konnte nicht erstellt werden.", "Could not create the link."));
        } finally {
            setBusy(false);
        }
    }

    async function revoke() {
        setBusy(true);
        try {
            await del("/api/termine/feed");
            setUrl("");
            setActive(false);
            toast.success(l("Kalender-Abo beendet. Der alte Link funktioniert nicht mehr.", "Subscription ended. The old link no longer works."));
        } catch (e) {
            toast.error(e instanceof Error ? e.message : l("Fehlgeschlagen.", "Failed."));
        } finally {
            setBusy(false);
        }
    }

    async function copy() {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
        } catch {
            toast.error(l("Kopieren nicht möglich.", "Could not copy."));
        }
    }

    if (active === null) return null;
    return (
        <Card className="mb-4">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarSync className="size-4" />
                    {l("Termine im eigenen Kalender", "Bookings in your own calendar")}
                </CardTitle>
                <CardDescription>
                    {l(
                        "Abonnieren Sie Ihre Buchungen in Google Kalender, Apple Kalender oder Outlook. Neue Termine erscheinen dort automatisch (meist innerhalb weniger Stunden).",
                        "Subscribe to your bookings in Google Calendar, Apple Calendar or Outlook. New appointments show up there automatically (usually within a few hours).",
                    )}
                </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
                {url ? (
                    <>
                        <div className="flex flex-wrap gap-2">
                            <Input readOnly value={url} aria-label={l("Abo-Link", "Subscription link")} className="min-w-64 flex-1 font-mono text-xs" />
                            <Button type="button" variant="outline" onClick={() => void copy()}>
                                {copied ? <Check /> : <Copy />}
                                {copied ? l("Kopiert", "Copied") : l("Kopieren", "Copy")}
                            </Button>
                        </div>
                        <ul className="list-disc pl-5 text-sm text-muted-foreground">
                            <li>{l("Google Kalender: Weitere Kalender „+“ → „Per URL“ → Link einfügen.", "Google Calendar: Other calendars “+” → “From URL” → paste the link.")}</li>
                            <li>{l("Apple Kalender: Ablage → Neues Kalenderabonnement.", "Apple Calendar: File → New Calendar Subscription.")}</li>
                            <li>{l("Outlook: Kalender hinzufügen → Aus dem Internet abonnieren.", "Outlook: Add calendar → Subscribe from web.")}</li>
                        </ul>
                        <p className="text-sm text-muted-foreground">
                            {l(
                                "Der Link enthält Kundennamen und Kontaktdaten: nur an Personen geben, die Ihre Termine sehen dürfen. Er wird aus Sicherheitsgründen nur jetzt angezeigt.",
                                "The link contains customer names and contact details: share it only with people allowed to see your bookings. For security it is only shown now.",
                            )}
                        </p>
                    </>
                ) : active ? (
                    <p className="text-sm text-muted-foreground">
                        {l(
                            "Ein Abo-Link ist aktiv. Aus Sicherheitsgründen wird er nur beim Erstellen angezeigt; ein neuer Link ersetzt den alten.",
                            "A subscription link is active. For security it is only shown when created; a new link replaces the old one.",
                        )}
                    </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant={active ? "outline" : "default"} disabled={busy} onClick={() => void create()}>
                        {busy ? <Loader2 className="animate-spin" /> : active ? <RefreshCw /> : <CalendarSync />}
                        {active ? l("Neuen Abo-Link erstellen", "Create a new link") : l("Abo-Link erstellen", "Create subscription link")}
                    </Button>
                    {active && (
                        <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => void revoke()}>
                            <Trash2 />
                            {l("Abo beenden", "End subscription")}
                        </Button>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
