import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, getLoggedInUser } from "@/lib/appwrite-server";
import { isMcpEnabled } from "@/lib/features";
import { rateLimit } from "@/lib/server/security";
import { resolveClient } from "@/lib/mcp/oauth";
import {
    createPersonalToken,
    listUserTokens,
    PERSONAL_TOKEN_EXPIRY_DAYS,
    parseScopes,
    revokeAllUserTokens,
    type PersonalTokenExpiryDays,
} from "@/lib/mcp/store";

export const dynamic = "force-dynamic";

/**
 * MCP connections for the signed-in user: personal tokens (create/list)
 * and OAuth-connected AI apps (listed alongside, revocable via [id]).
 * Plaintext token values are returned exactly once, on creation.
 */

export async function GET() {
    if (!isMcpEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const user = await getLoggedInUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    try {
        const { databases } = await createAdminClient();
        const items = await listUserTokens(databases, user.$id);
        // Resolve client names for OAuth connections.
        const names = new Map<string, string>();
        for (const item of items) {
            if (item.clientId && !names.has(item.clientId)) {
                const client = await resolveClient(databases, item.clientId).catch(() => null);
                if (client) names.set(client.clientId, client.clientName);
            }
        }
        return NextResponse.json(
            items.map((item) => ({ ...item, clientName: item.clientId ? names.get(item.clientId) ?? null : null })),
        );
    } catch {
        return NextResponse.json({ error: "Failed to load connections" }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    if (!isMcpEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const user = await getLoggedInUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const limit = rateLimit(`mcp:tokens:create:${user.$id}`, 10, 60_000);
    if (!limit.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

    let body: Record<string, unknown> = {};
    try {
        body = (await request.json()) as Record<string, unknown>;
    } catch { /* empty body keeps defaults */ }

    const label = typeof body.label === "string" && body.label.trim() ? body.label.trim() : "Personal token";
    const scopes = parseScopes(typeof body.scope === "string" ? body.scope : "read");
    const rawExpiry = body.expires_in_days;
    let expiresInDays: PersonalTokenExpiryDays | null = null;
    if (rawExpiry !== undefined && rawExpiry !== null) {
        if (
            typeof rawExpiry !== "number"
            || !PERSONAL_TOKEN_EXPIRY_DAYS.includes(rawExpiry as PersonalTokenExpiryDays)
        ) {
            return NextResponse.json({ error: "Invalid token expiry" }, { status: 400 });
        }
        expiresInDays = rawExpiry as PersonalTokenExpiryDays;
    }
    try {
        const { databases } = await createAdminClient();
        const created = await createPersonalToken(databases, user.$id, label, scopes, expiresInDays);
        return NextResponse.json({
            id: created.id,
            token: created.token,
            scope: scopes.join(" "),
            expires_at: created.expiresAt,
        }, { status: 201 });
    } catch {
        return NextResponse.json({ error: "Failed to create token" }, { status: 500 });
    }
}

/** Emergency stop from the settings danger zone: revoke all active grants. */
export async function DELETE() {
    if (!isMcpEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const user = await getLoggedInUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    try {
        const { databases } = await createAdminClient();
        const revoked = await revokeAllUserTokens(databases, user.$id);
        return NextResponse.json({ success: true, revoked });
    } catch {
        return NextResponse.json({ error: "Failed to revoke connections" }, { status: 500 });
    }
}
