import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/appwrite-server";
import { isMcpEnabled } from "@/lib/features";
import { clientIp, rateLimit } from "@/lib/server/security";
import { getIssuer, isExpectedResource, resolveClient } from "@/lib/mcp/oauth";
import { consumeAuthCode, rotateRefreshToken, type IssuedTokens } from "@/lib/mcp/store";

export const dynamic = "force-dynamic";

const invalidGrant = () => NextResponse.json({ error: "invalid_grant" }, { status: 400 });

function tokenResponse(issued: IssuedTokens) {
    return NextResponse.json({
        access_token: issued.accessToken,
        token_type: "Bearer",
        expires_in: issued.expiresInSec,
        refresh_token: issued.refreshToken,
        scope: issued.scopes.join(" "),
    }, { headers: { "Cache-Control": "no-store" } });
}

/** OAuth 2.1 token endpoint: authorization_code (PKCE S256) and refresh_token (rotating). */
export async function POST(request: NextRequest) {
    if (!isMcpEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const limit = rateLimit(`oauth:token:${clientIp(request)}`, 30, 60_000);
    if (!limit.ok) return NextResponse.json({ error: "temporarily_unavailable" }, { status: 429 });

    const form = await request.formData().catch(() => null);
    const get = (key: string) => {
        const value = form?.get(key);
        return typeof value === "string" ? value : "";
    };
    const clientId = get("client_id");
    if (!clientId) return NextResponse.json({ error: "invalid_client" }, { status: 400 });

    let databases;
    try {
        ({ databases } = await createAdminClient());
    } catch {
        return NextResponse.json({ error: "server_error" }, { status: 500 });
    }

    const client = await resolveClient(databases, clientId).catch(() => null);
    if (!client) return NextResponse.json({ error: "invalid_client" }, { status: 400 });

    if (!isExpectedResource(get("resource") || null, getIssuer())) {
        return NextResponse.json({ error: "invalid_target" }, { status: 400 });
    }

    const grantType = get("grant_type");
    if (grantType === "authorization_code") {
        const code = get("code");
        const redirectUri = get("redirect_uri");
        const codeVerifier = get("code_verifier");
        if (!code || !redirectUri || !codeVerifier) return invalidGrant();
        const issued = await consumeAuthCode(databases, code, { clientId, redirectUri, codeVerifier })
            .catch(() => null);
        return issued ? tokenResponse(issued) : invalidGrant();
    }
    if (grantType === "refresh_token") {
        const refreshToken = get("refresh_token");
        if (!refreshToken) return invalidGrant();
        const issued = await rotateRefreshToken(databases, refreshToken, clientId).catch(() => null);
        return issued ? tokenResponse(issued) : invalidGrant();
    }
    return NextResponse.json({ error: "unsupported_grant_type" }, { status: 400 });
}
