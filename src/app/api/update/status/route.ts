import { NextResponse, type NextRequest } from "next/server";
import { requireUpdateAccess } from "@/lib/server/updateAccess";
import { readUpdateStatus } from "@/lib/updateStatus";

export const dynamic = "force-dynamic";

/** Poll target for the dashboard banner while `scripts/update.mjs` runs. */
export async function GET(request: NextRequest) {
    const denied = await requireUpdateAccess(request);
    if (denied) return denied;
    return NextResponse.json(readUpdateStatus());
}
