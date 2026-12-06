"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BookOpenText, Plug, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { isMcpEnabled } from "@/lib/features";

const DISMISS_KEY = "rechly-mcp-announcement-dismissed-v1";

/**
 * One-time product announcement for the MCP connector. Dismissal is stored
 * per browser; the permanent discovery paths remain the sidebar, command
 * palette, settings tab, product page and help centre.
 */
export default function McpAnnouncement() {
    const { language } = useLanguage();
    const de = language === "de";
    const [dismissedNow, setDismissedNow] = useState(false);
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
    const visible = isMcpEnabled() && !previouslyDismissed && !dismissedNow;

    if (!visible) return null;

    const dismiss = () => {
        try {
            localStorage.setItem(DISMISS_KEY, "1");
        } catch {
            // The in-memory dismissal still applies for this session.
        }
        setDismissedNow(true);
    };

    return (
        <Card
            className="relative overflow-hidden border-primary/25 bg-primary/[0.04]"
            aria-labelledby="mcp-announcement-title"
        >
            <CardContent className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center">
                <span className="hidden size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground sm:inline-flex" aria-hidden="true">
                    <Sparkles className="size-6" />
                </span>
                <div className="min-w-0 flex-1 pr-8">
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge>{de ? "Neu" : "New"}</Badge>
                        <span className="text-xs font-semibold tracking-wider text-primary uppercase">
                            {de ? "KI-Verbindung per MCP" : "AI connection via MCP"}
                        </span>
                    </div>
                    <h2 id="mcp-announcement-title" className="mt-2 text-xl font-semibold tracking-tight">
                        {de ? "Rechly jetzt aus ChatGPT, Muse, Grok & Gemini steuern" : "Control Rechly from ChatGPT, Muse, Grok & Gemini"}
                    </h2>
                    <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
                        {de
                            ? "Frage offene Rechnungen ab, lege Kunden und Rechnungsentwürfe an, erfasse Ausgaben und rufe PDFs ab – direkt im Chat. Du entscheidest über Lese- oder Schreibzugriff und kannst jede Verbindung jederzeit widerrufen."
                            : "Ask about open invoices, create clients and draft invoices, record expenses and fetch PDFs — directly in chat. You choose read-only or write access and can revoke every connection at any time."}
                    </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                    <Button asChild>
                        <Link href="/dashboard/settings?tab=connections">
                            <Plug aria-hidden="true" />
                            {de ? "Jetzt verbinden" : "Connect now"}
                        </Link>
                    </Button>
                    <Button asChild variant="outline">
                        <Link href="/hilfe/mcp-prompt-bibliothek" target="_blank" rel="noopener noreferrer">
                            <BookOpenText aria-hidden="true" />
                            {de ? "Prompts ansehen" : "Browse prompts"}
                        </Link>
                    </Button>
                </div>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute top-3 right-3"
                    onClick={dismiss}
                    aria-label={de ? "MCP-Hinweis schließen" : "Dismiss MCP announcement"}
                >
                    <X aria-hidden="true" />
                </Button>
            </CardContent>
        </Card>
    );
}
