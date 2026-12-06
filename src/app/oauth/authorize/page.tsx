import { notFound } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import AuthorizeFlow from "@/components/mcp/AuthorizeFlow";
import { createAdminClient, getLoggedInUser } from "@/lib/appwrite-server";
import { isMcpEnabled } from "@/lib/features";
import { parseAuthorizeParams } from "@/lib/mcp/oauth";
import { getClient, parseScopes } from "@/lib/mcp/store";

export const dynamic = "force-dynamic";

/**
 * OAuth authorize page ("Login with Rechly"). The request is validated
 * server-side against the registered client before anything renders;
 * invalid requests get a plain error — never a redirect to an
 * unvalidated URI.
 */
export default async function AuthorizePage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    if (!isMcpEnabled()) notFound();
    const raw = await searchParams;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(raw)) {
        if (typeof value === "string") params.set(key, value);
    }

    const parsed = parseAuthorizeParams(params);
    let invalid = !parsed.ok;
    let clientName = "";
    if (parsed.ok) {
        try {
            const { databases } = await createAdminClient();
            const client = await getClient(databases, parsed.value.clientId);
            if (!client || !client.redirectUris.includes(parsed.value.redirectUri)) {
                invalid = true;
            } else {
                clientName = client.clientName;
            }
        } catch {
            invalid = true;
        }
    }

    const user = invalid ? null : await getLoggedInUser();

    return (
        <AuthShell mode="login" title="Rechly" subtitle="">
            {invalid || !parsed.ok ? (
                <p className="text-sm text-destructive">
                    Diese Verbindungsanfrage ist ungültig oder abgelaufen. / This connection request is invalid or expired.
                </p>
            ) : (
                <AuthorizeFlow
                    request={{
                        clientId: parsed.value.clientId,
                        clientName,
                        redirectUri: parsed.value.redirectUri,
                        codeChallenge: parsed.value.codeChallenge,
                        scope: parsed.value.scope,
                        state: parsed.value.state,
                        scopes: parseScopes(parsed.value.scope),
                    }}
                    signedInEmail={user?.email ?? null}
                />
            )}
        </AuthShell>
    );
}
