"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Lock, Mail, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";

export interface AuthorizeRequestView {
    clientId: string;
    clientName: string;
    redirectUri: string;
    codeChallenge: string;
    scope: string | null;
    state: string | null;
    resource: string | null;
    scopes: string[];
}

/**
 * Login (when signed out) + consent for an MCP OAuth connection. The
 * signed-in state is decided by the server page; after login we refresh
 * so the server re-renders with the session, then ask for consent.
 */
export default function AuthorizeFlow({
    request,
    signedInEmail,
}: {
    request: AuthorizeRequestView;
    signedInEmail: string | null;
}) {
    const router = useRouter();
    const { login } = useAuth();
    const { t } = useLanguage();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);

    const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setBusy(true);
        try {
            await login(email, password);
            router.refresh();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : t("auth.loginFailed"));
            setBusy(false);
        }
    };

    const decide = async (decision: "allow" | "deny") => {
        setBusy(true);
        try {
            const res = await fetch("/api/oauth/authorize", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    client_id: request.clientId,
                    redirect_uri: request.redirectUri,
                    code_challenge: request.codeChallenge,
                    scope: request.scope,
                    state: request.state,
                    resource: request.resource,
                    decision,
                }),
            });
            const data = (await res.json()) as { redirectTo?: string; error?: string };
            if (!res.ok || !data.redirectTo) throw new Error(data.error || "error");
            window.location.assign(data.redirectTo);
        } catch {
            toast.error(t("mcp.invalidRequest"));
            setBusy(false);
        }
    };

    if (!signedInEmail) {
        return (
            <form onSubmit={handleLogin} className="flex flex-col gap-4">
                <p className="text-sm text-muted-foreground">
                    <strong>{request.clientName}</strong> {t("mcp.consentDescription")} {t("mcp.loginFirst")}
                </p>
                <div className="flex flex-col gap-2">
                    <Label htmlFor="mcp-email">{t("auth.email")}</Label>
                    <div className="relative">
                        <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input id="mcp-email" type="email" autoComplete="email" required className="pl-9" value={email} onChange={(e) => setEmail(e.target.value)} />
                    </div>
                </div>
                <div className="flex flex-col gap-2">
                    <Label htmlFor="mcp-password">{t("auth.password")}</Label>
                    <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input id="mcp-password" type="password" autoComplete="current-password" required className="pl-9" value={password} onChange={(e) => setPassword(e.target.value)} />
                    </div>
                </div>
                <Button type="submit" disabled={busy}>
                    {busy && <Loader2 className="animate-spin" />}
                    {t("auth.login")}
                </Button>
            </form>
        );
    }

    return (
        <div className="flex flex-col gap-5">
            <p className="text-sm text-muted-foreground">
                {t("mcp.signedInAs")} <strong className="text-foreground">{signedInEmail}</strong>
            </p>
            <p className="text-sm">
                <strong>{request.clientName}</strong> {t("mcp.consentDescription")}
            </p>
            <ul className="flex flex-col gap-2 text-sm">
                <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0" />
                    <span>{t("mcp.consentRead")}</span>
                </li>
                {request.scopes.includes("write") && (
                    <li className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0" />
                        <span>{t("mcp.consentWrite")}</span>
                    </li>
                )}
            </ul>
            <p className="text-xs text-muted-foreground">{t("mcp.consentNote")}</p>
            <div className="flex gap-2">
                <Button type="button" disabled={busy} onClick={() => void decide("allow")}>
                    {busy && <Loader2 className="animate-spin" />}
                    {t("mcp.allow")}
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => void decide("deny")}>
                    <X />
                    {t("mcp.deny")}
                </Button>
            </div>
        </div>
    );
}
