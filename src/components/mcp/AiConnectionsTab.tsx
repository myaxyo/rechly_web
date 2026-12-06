"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiDelete, apiGet, apiPost } from "@/lib/apiClient";
import { useLanguage } from "@/contexts/LanguageContext";

interface ConnectionItem {
    id: string;
    kind: "personal" | "oauth_access" | "oauth_refresh";
    label: string | null;
    clientId: string | null;
    clientName: string | null;
    scopes: string;
    createdAt: string;
    revoked: boolean;
}

/**
 * Settings tab for MCP connections: shows the connector address, OAuth
 * connected AI apps, and personal access tokens (create once, revoke
 * anytime). Delivered as its own tab component like the booking settings.
 */
export default function AiConnectionsTab() {
    const { t, language } = useLanguage();
    const [items, setItems] = useState<ConnectionItem[] | null>(null);
    const [label, setLabel] = useState("");
    const [scope, setScope] = useState("read");
    const [busy, setBusy] = useState(false);
    const [newToken, setNewToken] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [origin, setOrigin] = useState("");

    useEffect(() => { setOrigin(window.location.origin); }, []);

    const load = useCallback(async () => {
        try {
            setItems(await apiGet<ConnectionItem[]>("/api/mcp/tokens", "load failed"));
        } catch {
            toast.error(t("mcp.loadError"));
            setItems([]);
        }
    }, [t]);

    useEffect(() => { void load(); }, [load]);

    const createToken = async () => {
        setBusy(true);
        try {
            const created = await apiPost<{ id: string; token: string }>(
                "/api/mcp/tokens",
                { label: label.trim() || undefined, scope },
                "create failed",
            );
            setNewToken(created.token);
            setLabel("");
            await load();
        } catch {
            toast.error(t("mcp.createdError"));
        } finally {
            setBusy(false);
        }
    };

    const revoke = async (id: string) => {
        setBusy(true);
        try {
            await apiDelete(`/api/mcp/tokens/${id}`, "revoke failed");
            toast.success(t("mcp.revokeSuccess"));
            await load();
        } catch {
            toast.error(t("mcp.loadError"));
        } finally {
            setBusy(false);
        }
    };

    const copy = async (value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch { /* clipboard unavailable; user can select manually */ }
    };

    const connections = (items ?? []).filter((i) => i.kind !== "personal");
    const tokens = (items ?? []).filter((i) => i.kind === "personal");
    // An OAuth grant shows up as an access+refresh pair; present one row per app.
    const apps = new Map<string, ConnectionItem>();
    for (const item of connections) {
        const key = item.clientId ?? item.id;
        const existing = apps.get(key);
        if (!existing || (existing.revoked && !item.revoked)) apps.set(key, item);
    }

    return (
        <div className="flex flex-col gap-4">
            <Card>
                <CardHeader>
                    <CardTitle>{t("mcp.title")}</CardTitle>
                    <CardDescription>{t("mcp.description")}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                    <Label>{t("mcp.endpoint")}</Label>
                    <div className="flex gap-2">
                        <Input readOnly value={origin ? `${origin}/api/mcp` : ""} className="font-mono text-sm" />
                        <Button type="button" variant="outline" onClick={() => void copy(`${origin}/api/mcp`)}>
                            {copied ? <Check /> : <Copy />}
                            {copied ? t("mcp.copied") : t("mcp.copy")}
                        </Button>
                    </div>
                    <p className="text-sm font-medium">{t("mcp.howtoTitle")}</p>
                    <p className="text-sm text-muted-foreground">{t("mcp.howto")}</p>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>{t("mcp.connectedTitle")}</CardTitle>
                </CardHeader>
                <CardContent>
                    {items === null ? (
                        <Loader2 className="animate-spin" />
                    ) : apps.size === 0 ? (
                        <p className="text-sm text-muted-foreground">{t("mcp.connectedEmpty")}</p>
                    ) : (
                        <ul className="flex flex-col gap-2">
                            {[...apps.values()].map((item) => (
                                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0">
                                    <span className="text-sm">
                                        <strong>{item.clientName ?? "AI app"}</strong>{" "}
                                        <span className="text-muted-foreground">
                                            · {new Date(item.createdAt).toLocaleDateString(language === "de" ? "de-DE" : "en-GB")}
                                            {item.revoked ? ` · ${t("mcp.revoked")}` : ""}
                                        </span>
                                    </span>
                                    {!item.revoked && (
                                        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void revoke(item.id)}>
                                            <Trash2 />
                                            {t("mcp.revoke")}
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>{t("mcp.tokensTitle")}</CardTitle>
                    <CardDescription>{t("mcp.tokensDescription")}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-wrap gap-2">
                        <Input
                            value={label}
                            onChange={(e) => setLabel(e.target.value)}
                            placeholder={t("mcp.tokenLabel")}
                            className="max-w-sm"
                            maxLength={100}
                        />
                        <select
                            aria-label="Scope"
                            value={scope}
                            onChange={(e) => setScope(e.target.value)}
                            className="h-9 rounded-md border bg-background px-2 text-sm"
                        >
                            <option value="read">{t("mcp.scopeRead")}</option>
                            <option value="read write">{t("mcp.scopeWrite")}</option>
                        </select>
                        <Button type="button" disabled={busy} onClick={() => void createToken()}>
                            {busy ? <Loader2 className="animate-spin" /> : <Plus />}
                            {t("mcp.createToken")}
                        </Button>
                    </div>
                    {newToken && (
                        <div className="flex flex-col gap-2">
                            <p className="text-sm font-medium">{t("mcp.tokenCreated")}</p>
                            <div className="flex gap-2">
                                <Input readOnly value={newToken} className="font-mono text-sm" />
                                <Button type="button" variant="outline" onClick={() => void copy(newToken)}>
                                    {copied ? <Check /> : <Copy />}
                                    {copied ? t("mcp.copied") : t("mcp.copy")}
                                </Button>
                            </div>
                        </div>
                    )}
                    {items !== null && tokens.length > 0 && (
                        <ul className="flex flex-col gap-2">
                            {tokens.map((item) => (
                                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0">
                                    <span className="text-sm">
                                        {item.label ?? "Token"}{" "}
                                        <span className="text-muted-foreground">
                                            · {new Date(item.createdAt).toLocaleDateString(language === "de" ? "de-DE" : "en-GB")}
                                            {item.revoked ? ` · ${t("mcp.revoked")}` : ""}
                                        </span>
                                    </span>
                                    {!item.revoked && (
                                        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void revoke(item.id)}>
                                            <Trash2 />
                                            {t("mcp.revoke")}
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
