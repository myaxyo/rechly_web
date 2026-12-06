import { NextResponse } from "next/server";
import { createAdminClient, getLoggedInUser } from "@/lib/appwrite-server";
import { isMcpEnabled } from "@/lib/features";
import { revokeToken } from "@/lib/mcp/store";

export const dynamic = "force-dynamic";

/** Revoke one of the signed-in user's MCP tokens / AI-app connections. */
export async function DELETE(
    _request: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    if (!isMcpEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const user = await getLoggedInUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    const { id } = await params;
    try {
        const { databases } = await createAdminClient();
        const revoked = await revokeToken(databases, user.$id, id);
        return revoked
            ? NextResponse.json({ success: true })
            : NextResponse.json({ error: "Not found" }, { status: 404 });
    } catch {
        return NextResponse.json({ error: "Failed to revoke" }, { status: 500 });
    }
}
