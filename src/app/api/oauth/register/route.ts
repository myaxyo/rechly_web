import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/appwrite-server";
import { isMcpEnabled } from "@/lib/features";
import { clientIp, rateLimit } from "@/lib/server/security";
import { isValidRedirectUri } from "@/lib/mcp/oauth";
import { MCP_SCOPES, registerClient } from "@/lib/mcp/store";

export const dynamic = "force-dynamic";

/**
 * RFC 7591 dynamic client registration. Rechly issues public clients only:
 * no client secret, PKCE (S256) is mandatory at authorize time.
 */
export async function POST(request: NextRequest) {
    if (!isMcpEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const limit = rateLimit(`oauth:register:${clientIp(request)}`, 10, 60_000);
    if (!limit.ok) {
        return NextResponse.json({ error: "temporarily_unavailable" }, { status: 429 });
    }

    let body: Record<string, unknown>;
    try {
        body = (await request.json()) as Record<string, unknown>;
    } catch {
        return NextResponse.json({ error: "invalid_client_metadata" }, { status: 400 });
    }

    const redirectUris = Array.isArray(body.redirect_uris)
        ? body.redirect_uris.filter((u): u is string => typeof u === "string")
        : [];
    if (redirectUris.length === 0 || redirectUris.length > 10 || !redirectUris.every(isValidRedirectUri)) {
        return NextResponse.json(
            { error: "invalid_redirect_uri", error_description: "Provide 1-10 https (or loopback http) redirect URIs." },
            { status: 400 },
        );
    }

    let databases;
    try {
        ({ databases } = await createAdminClient());
    } catch {
        return NextResponse.json({ error: "server_error" }, { status: 500 });
    }

    const clientName = typeof body.client_name === "string" ? body.client_name : "AI app";
    const client = await registerClient(databases, clientName, redirectUris);
    return NextResponse.json({
        client_id: client.clientId,
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: MCP_SCOPES.join(" "),
    }, { status: 201 });
}
