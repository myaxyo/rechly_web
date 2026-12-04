import { NextResponse, type NextRequest } from "next/server";
import { getLoggedInUser } from "@/lib/appwrite-server";
import { getOptionalEnv } from "@/lib/env";
import { hasOperatorSecret } from "@/lib/server/security";

/**
 * Access gate for the local self-update endpoints (/api/update/*).
 *
 * A request passes with either an authenticated Rechly session (the normal
 * dashboard-banner path; desktop mode resolves to the local user) or the
 * operator bearer secret (CLEANUP_API_SECRET, for terminal/curl use,
 * compared in constant time via hasOperatorSecret). This replaces the old
 * Host-header-only check: Host is client-controlled wherever a proxy or a
 * directly exposed port forwards it, so it cannot authenticate anyone.
 */
export async function requireUpdateAccess(
    request: NextRequest,
): Promise<NextResponse | null> {
    if (hasOperatorSecret(request, getOptionalEnv("CLEANUP_API_SECRET"))) {
        return null;
    }
    const user = await getLoggedInUser();
    if (user) return null;
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
}
