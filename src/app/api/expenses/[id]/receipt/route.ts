import { NextRequest, NextResponse } from "next/server";
import { createSessionClient, createAdminClient } from "@/lib/appwrite-server";
import {
    getExpenseReceipt,
    uploadExpenseReceipt,
} from "@/lib/server/expenseWrite";

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;
    try {
        let account;
        try {
            const sessionClient = await createSessionClient();
            account = sessionClient.account;
        } catch {
            return NextResponse.json(
                { error: "Not authenticated" },
                { status: 401 },
            );
        }

        const backend = await createAdminClient();
        const user = await account.get();

        const formData = await request.formData();
        const file = formData.get("file") as File | null;

        const result = await uploadExpenseReceipt(backend, user.$id, id, file);
        return NextResponse.json(result.body, { status: result.status });
    } catch (error) {
        console.error("Receipt upload error:", error);
        return NextResponse.json(
            { error: "Failed to upload receipt" },
            { status: 500 },
        );
    }
}

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;
    try {
        let account;
        try {
            const sessionClient = await createSessionClient();
            account = sessionClient.account;
        } catch {
            return NextResponse.json(
                { error: "Not authenticated" },
                { status: 401 },
            );
        }

        const backend = await createAdminClient();
        const user = await account.get();

        const result = await getExpenseReceipt(backend, user.$id, id);
        if ("file" in result) {
            return new Response(result.file.data, { headers: result.file.headers });
        }
        return NextResponse.json(result.body, { status: result.status });
    } catch (error) {
        // A session that is no longer valid fails at account.get().
        if ((error as { code?: unknown } | null)?.code === 401) {
            return NextResponse.json(
                { error: "Not authenticated" },
                { status: 401 },
            );
        }
        console.error("Receipt download error:", error);
        return NextResponse.json(
            { error: "Failed to load receipt" },
            { status: 500 },
        );
    }
}
