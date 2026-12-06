import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/appwrite-server";
import { isMcpEnabled } from "@/lib/features";
import { buildAttachmentDisposition } from "@/lib/eRechnung/disposition";
import { clientIp, rateLimit } from "@/lib/server/security";
import { getFileSigningSecret, verifyFileLink } from "@/lib/mcp/fileLinks";
import { generateInvoicePdf, InvoicePdfError } from "@/lib/server/invoicePdf";

export const dynamic = "force-dynamic";

/**
 * Signed, expiring invoice-PDF download for MCP clients. The token binds
 * user + invoice for 15 minutes; no session or bearer needed at download
 * time, so the link works when a chat client/user opens it in a browser.
 */
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ token: string }> },
) {
    if (!isMcpEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const limit = rateLimit(`mcp:files:${clientIp(request)}`, 30, 60_000);
    if (!limit.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

    const secret = getFileSigningSecret();
    if (!secret) return NextResponse.json({ error: "Server configuration error" }, { status: 500 });

    const { token } = await params;
    const verified = verifyFileLink(secret, token);
    if (!verified) return NextResponse.json({ error: "Link expired or invalid" }, { status: 403 });

    try {
        const { databases } = await createAdminClient();
        const { buffer, invoiceNumber } = await generateInvoicePdf(databases, verified.userId, verified.invoiceId);
        return new Response(new Uint8Array(buffer), {
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": buildAttachmentDisposition("zugferd", invoiceNumber, "pdf"),
                "Cache-Control": "private, no-store",
            },
        });
    } catch (error) {
        if (error instanceof InvoicePdfError) {
            return NextResponse.json({ error: error.message }, { status: error.status });
        }
        console.error("MCP file download error:", error instanceof Error ? error.message : "unknown");
        return NextResponse.json({ error: "Failed to generate PDF" }, { status: 500 });
    }
}
