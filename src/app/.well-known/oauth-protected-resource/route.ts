import { NextResponse } from "next/server";
import { isMcpEnabled } from "@/lib/features";
import { getIssuer, protectedResourceMetadata } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** RFC 9728 protected-resource discovery for the MCP endpoint. */
export async function GET() {
    const issuer = getIssuer();
    if (!isMcpEnabled() || !issuer) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json(protectedResourceMetadata(issuer));
}
