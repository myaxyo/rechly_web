import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/appwrite-server";
import { isMcpEnabled } from "@/lib/features";
import { revokeBySecret } from "@/lib/mcp/store";

export const dynamic = "force-dynamic";

/** RFC 7009 revocation: always 200, whether the token existed or not. */
export async function POST(request: NextRequest) {
    if (!isMcpEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const form = await request.formData().catch(() => null);
    const token = form?.get("token");
    if (typeof token === "string" && token) {
        try {
            const { databases } = await createAdminClient();
            await revokeBySecret(databases, token);
        } catch { /* revocation stays a silent 200 per RFC 7009 */ }
    }
    return new NextResponse(null, { status: 200 });
}
