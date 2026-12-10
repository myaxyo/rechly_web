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
        <Card className="border-primary/25 bg-primary/[0.04] py-0" aria-labelledby="mcp-announcement-title">
            <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground sm:inline-flex" aria-hidden="true">
                    <Sparkles className="size-4" />
                </span>
                <div className="min-w-0 flex-1 basis-64">
                    <p id="mcp-announcement-title" className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <Badge>{de ? "Neu" : "New"}</Badge>
                        {de ? "Rechly aus ChatGPT, Muse, Grok & Gemini steuern" : "Control Rechly from ChatGPT, Muse, Grok & Gemini"}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {de
                            ? "Rechnungen abfragen, Entwürfe und Ausgaben anlegen, PDFs abrufen – direkt im Chat, mit widerrufbarem Lese- oder Schreibzugriff."
                            : "Query invoices, create drafts and expenses, fetch PDFs — right in chat, with revocable read or write access."}
                    </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button asChild size="sm">
                        <Link href="/dashboard/settings?tab=connections">
                            <Plug aria-hidden="true" />
                            {de ? "Verbinden" : "Connect"}
                        </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                        <Link href="/hilfe/mcp-prompt-bibliothek" target="_blank" rel="noopener noreferrer">
                            <BookOpenText aria-hidden="true" />
                            {de ? "Prompts ansehen" : "Browse prompts"}
                        </Link>
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={dismiss}
                        aria-label={de ? "MCP-Hinweis schließen" : "Dismiss MCP announcement"}
                    >
                        <X aria-hidden="true" />
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}
