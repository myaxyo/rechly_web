import { NextResponse } from "next/server";
import { createAdminClient, getLoggedInUser } from "@/lib/appwrite-server";
import { isMcpEnabled } from "@/lib/features";
import { listUserAuditActivity } from "@/lib/mcp/audit";
import { resolveClient } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/**
 * Recent write/PDF activity for the signed-in user's MCP settings page.
 * Returns metadata only (tool, credential kind/client, result, target id),
 * never token values or document contents.
 */
export async function GET() {
    if (!isMcpEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const user = await getLoggedInUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    try {
        const { databases } = await createAdminClient();
        const items = await listUserAuditActivity(databases, user.$id, 30);
        const names = new Map<string, string>();
        for (const item of items) {
            if (item.clientId && !names.has(item.clientId)) {
                const client = await resolveClient(databases, item.clientId).catch(() => null);
                if (client) names.set(client.clientId, client.clientName);
            }
        }
        return NextResponse.json(
            items.map((item) => ({
                ...item,
                clientName: item.clientId ? names.get(item.clientId) ?? null : null,
            })),
        );
    } catch {
        return NextResponse.json({ error: "Failed to load activity" }, { status: 500 });
    }
}
