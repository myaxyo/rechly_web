import { NextResponse } from "next/server";
import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite-server";
import { allDocuments } from "@/lib/server/pagination";
import { DB, T, tokenHash } from "@/lib/termine/store";
import type { AppointmentRow } from "@/lib/termine/booking";
import { FEED_FUTURE_DAYS, FEED_PAST_DAYS, FEED_TOKEN_PURPOSE, buildFeedIcs } from "@/lib/termine/feed";
import { clientIp, rateLimit } from "@/lib/termine/ratelimit";

const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/** Calendar subscription (iCalendar) for Google, Apple or Outlook; the token is the only credential. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
    const { token } = await params;
    if (!/^[0-9a-f]{64}$/i.test(token)) return notFound();
    const rl = rateLimit(`feed:${clientIp(request)}:${token.slice(0, 8)}`, 60, 3_600_000);
    if (!rl.ok) return new NextResponse("Too many requests", { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });
    try {
        const { databases } = await createAdminClient();
        const found = await databases.listDocuments(DB, T.TOKENS, [Query.equal("tokenHash", tokenHash(token)), Query.limit(1)]);
        const row = found.documents[0] as unknown as { userId: string; purpose: string } | undefined;
        if (!row || row.purpose !== FEED_TOKEN_PURPOSE) return notFound();
        const now = Date.now();
        const from = new Date(now - FEED_PAST_DAYS * 86_400_000).toISOString();
        const to = new Date(now + FEED_FUTURE_DAYS * 86_400_000).toISOString();
        const [appointments, settings] = await Promise.all([
            allDocuments(
                (q) => databases.listDocuments(DB, T.APPOINTMENTS, q),
                [Query.equal("userId", row.userId), Query.greaterThanEqual("startUtc", from), Query.lessThan("startUtc", to)],
            ),
            databases.listDocuments(DB, T.SETTINGS, [Query.equal("userId", row.userId), Query.limit(1)]),
        ]);
        const name = String((settings.documents[0] as unknown as { displayName?: string } | undefined)?.displayName ?? "Rechly");
        return new NextResponse(buildFeedIcs(appointments as unknown as AppointmentRow[], name), {
            headers: {
                "Content-Type": "text/calendar;charset=utf-8",
                "Content-Disposition": 'inline; filename="termine.ics"',
                "Cache-Control": "private, max-age=300",
                "X-Robots-Tag": "noindex, nofollow",
                "Referrer-Policy": "no-referrer",
            },
        });
    } catch {
        return new NextResponse("Calendar unavailable", { status: 503 });
    }
}
