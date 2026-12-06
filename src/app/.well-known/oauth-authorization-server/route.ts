import { NextResponse } from "next/server";
import { isMcpEnabled } from "@/lib/features";
import { authorizationServerMetadata, getIssuer } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** RFC 8414 authorization-server discovery for MCP OAuth clients. */
export async function GET() {
    const issuer = getIssuer();
    if (!isMcpEnabled() || !issuer) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json(authorizationServerMetadata(issuer));
}
