import { NextResponse } from "next/server";
import { Query } from "node-appwrite";
import { businessContext, authFail } from "../_lib";
import { DB, T, TermineError, newId, newToken, tokenHash, type Row } from "@/lib/termine/store";
import { FEED_TOKEN_APPOINTMENT_ID, FEED_TOKEN_EXPIRES, FEED_TOKEN_PURPOSE } from "@/lib/termine/feed";
import { getSiteUrl } from "@/lib/env";

function fail(error: unknown) {
    const auth = authFail(error);
    if (auth) return auth;
    if (error instanceof TermineError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Kalender-Abo ist derzeit nicht verfügbar." }, { status: 500 });
}

async function feedTokens(store: Awaited<ReturnType<typeof businessContext>>["store"]) {
    return store.list<Row & { purpose: string }>(T.TOKENS, [
        Query.equal("appointmentId", FEED_TOKEN_APPOINTMENT_ID),
        Query.equal("purpose", FEED_TOKEN_PURPOSE),
    ]);
}

/** Whether a calendar subscription link exists (the link itself is only shown once). */
export async function GET() {
    try {
        const { store } = await businessContext();
        return NextResponse.json({ active: (await feedTokens(store)).length > 0 });
    } catch (error) {
        return fail(error);
    }
}

/** Create a new subscription link; any previous link stops working. */
export async function POST(request: Request) {
    try {
        const { store, userId } = await businessContext();
        for (const row of await feedTokens(store)) await store.db.deleteDocument(DB, T.TOKENS, row.$id);
        const token = newToken();
        await store.db.createDocument(
            DB,
            T.TOKENS,
            newId(),
            {
                userId,
                appointmentId: FEED_TOKEN_APPOINTMENT_ID,
                purpose: FEED_TOKEN_PURPOSE,
                tokenHash: tokenHash(token),
                expiresAt: FEED_TOKEN_EXPIRES,
            },
            store.perms(),
        );
        const origin = request.headers.get("origin") || getSiteUrl();
        return NextResponse.json({ url: new URL(`/api/termine/feed/${token}`, origin).toString() }, { status: 201 });
    } catch (error) {
        return fail(error);
    }
}

/** Revoke the subscription link. */
export async function DELETE() {
    try {
        const { store } = await businessContext();
        for (const row of await feedTokens(store)) await store.db.deleteDocument(DB, T.TOKENS, row.$id);
        return NextResponse.json({ ok: true });
    } catch (error) {
        return fail(error);
    }
}
