"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { CalendarCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { isTermineEnabled } from "@/lib/features";

const DISMISS_KEY = "rechly-termine-announcement-dismissed-v1";

/** Invites users without a live booking page to set up online booking. */
export default function TermineAnnouncement() {
    const { language } = useLanguage();
    const de = language === "de";
    const [dismissedNow, setDismissedNow] = useState(false);
    const [needsSetup, setNeedsSetup] = useState(false);
    const previouslyDismissed = useSyncExternalStore(
        () => () => undefined,
        () => {
            try {
                return localStorage.getItem(DISMISS_KEY) === "1";
            } catch {
                return false;
            }
        },
        () => true,
    );

    useEffect(() => {
        if (!isTermineEnabled() || previouslyDismissed) return;
        fetch("/api/termine/settings", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((res: { settings?: { enabled?: boolean; published?: boolean } | null } | null) => {
                if (res) setNeedsSetup(!(res.settings?.enabled && res.settings?.published));
            })
            .catch(() => undefined);
    }, [previouslyDismissed]);

    if (!needsSetup || previouslyDismissed || dismissedNow) return null;

    const dismiss = () => {
        try {
            localStorage.setItem(DISMISS_KEY, "1");
        } catch {
            // The in-memory dismissal still applies for this session.
        }
        setDismissedNow(true);
    };

    return (
        <Card className="border-primary/25 bg-primary/[0.04] py-0" aria-labelledby="termine-announcement-title">
            <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground sm:inline-flex" aria-hidden="true">
                    <CalendarCheck className="size-4" />
                </span>
                <div className="min-w-0 flex-1 basis-64">
                    <p id="termine-announcement-title" className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <Badge>{de ? "Kostenlos" : "Free"}</Badge>
                        {de ? "Kunden buchen Termine online" : "Let customers book online"}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {de
                            ? "Eigene Buchungsseite mit Erinnerungs-E-Mails, Kalender-Abo und Rechnung per Klick nach dem Termin. In wenigen Minuten eingerichtet."
                            : "Your own booking page with reminder emails, calendar subscription and one-click invoices after the appointment. Set up in minutes."}
                    </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button asChild size="sm">
                        <Link href="/dashboard/settings?tab=booking">{de ? "Online-Buchung einrichten" : "Set up online booking"}</Link>
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" onClick={dismiss} aria-label={de ? "Hinweis schließen" : "Dismiss"}>
                        <X aria-hidden="true" />
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}
