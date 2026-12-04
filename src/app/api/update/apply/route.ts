import { NextResponse, type NextRequest } from "next/server";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { inAppUpdateAllowed, isLoopbackHostname } from "@/lib/updateCheck";
import { clientIp, rateLimit } from "@/lib/server/security";
import { requireUpdateAccess } from "@/lib/server/updateAccess";
import { readUpdateStatus, writeUpdateStatus } from "@/lib/updateStatus";

export const dynamic = "force-dynamic";

function isLoopbackRequest(request: NextRequest): boolean {
    const host = request.headers.get("host") || "";
    const hostname = host.startsWith("[")
        ? host.slice(0, host.indexOf("]") + 1)
        : host.split(":")[0];
    return isLoopbackHostname(hostname);
}

/**
 * Starts a local self-update (`scripts/update.mjs`) as a detached process.
 *
 * Guarded in depth; no single check is load-bearing:
 * - install shape: only local installs qualify (desktop mode, dev run, or a
 *   loopback public app URL), decided from operator-controlled env via
 *   inAppUpdateAllowed — a hosted deployment is off by default, and
 *   RECHLY_ALLOW_IN_APP_UPDATE=0 disables it everywhere;
 * - authentication: a signed-in Rechly session or the operator bearer
 *   secret (requireUpdateAccess) — the previous Host-header-only check was
 *   spoofable wherever a proxy forwards Host or the port is exposed;
 * - loopback Host and the custom header stay as extra layers so a random
 *   website in the user's browser cannot trigger it cross-origin;
 * - attempts are rate-limited per client IP.
 * Terminal users can always run `npm run update` instead.
 */
export async function POST(request: NextRequest) {
    if (!inAppUpdateAllowed(process.env)) {
        return NextResponse.json(
            { error: "In-app updates are disabled on this install. Run: npm run update" },
            { status: 403 },
        );
    }
    const attempts = rateLimit(`update:apply:${clientIp(request)}`, 5, 60_000);
    if (!attempts.ok) {
        return NextResponse.json(
            { error: "Too many attempts. Please wait a minute and try again." },
            { status: 429, headers: { "Retry-After": String(attempts.retryAfterSec ?? 60) } },
        );
    }
    const denied = await requireUpdateAccess(request);
    if (denied) return denied;
    if (!isLoopbackRequest(request)) {
        return NextResponse.json({ error: "Local updates are only available on localhost." }, { status: 403 });
    }
    if (request.headers.get("x-rechly-update") !== "1") {
        return NextResponse.json({ error: "Missing update header." }, { status: 403 });
    }

    const script = path.join(process.cwd(), "scripts", "update.mjs");
    if (!existsSync(script)) {
        return NextResponse.json(
            { error: "scripts/update.mjs not found. Run: npm run update" },
            { status: 500 },
        );
    }
    if (readUpdateStatus().state === "running") {
        return NextResponse.json({ started: false, reason: "already-running" });
    }

    writeUpdateStatus({
        state: "running",
        step: "starting",
        message: "Update started…",
        startedAt: new Date().toISOString(),
        finishedAt: null,
    });

    const child = spawn(process.execPath, [script, "--apply"], {
        cwd: process.cwd(),
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env: { ...process.env, RECHLY_UPDATE_FROM_APP: "1" },
    });
    child.unref();

    return NextResponse.json({ started: true });
}
