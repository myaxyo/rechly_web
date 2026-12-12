import { NextRequest, NextResponse } from "next/server";
import {
    createSessionClient,
    createAdminClient,
    DATABASE_ID,
    COLLECTIONS,
} from "@/lib/appwrite-server";
import { deleteExpense, updateExpense } from "@/lib/server/expenseWrite";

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

        const { databases } = await createAdminClient();
        const user = await account.get();

        const doc = await databases.getDocument(
            DATABASE_ID,
            COLLECTIONS.EXPENSES,
            id,
        );
        if (doc.userId !== user.$id) {
            return NextResponse.json({ error: "Not found" }, { status: 404 });
        }

        return NextResponse.json({
            id: doc.$id,
            date: doc.date,
            vendor_name: doc.vendorName,
            description: doc.description ?? undefined,
            amount_net: doc.amountNet ?? 0,
            vat_amount: doc.vatAmount ?? 0,
            amount_gross: doc.amountGross ?? 0,
            vat_rate_percent: doc.vatRatePercent ?? 19,
            category: doc.category || "other",
            payment_method: doc.paymentMethod || "bank_transfer",
            receipt_file_id: doc.receiptFileId ?? undefined,
            status: doc.status || "pending",
            created_at: new Date(doc.$createdAt).getTime(),
            updated_at: new Date(doc.$updatedAt).getTime(),
        });
    } catch {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
}

export async function PUT(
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
        const body = await request.json();

        const result = await updateExpense(backend, user.$id, id, body);
        return NextResponse.json(result.body, { status: result.status });
    } catch {
        return NextResponse.json(
            { error: "Failed to update" },
            { status: 500 },
        );
    }
}

export async function DELETE(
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

        const result = await deleteExpense(backend, user.$id, id);
        return NextResponse.json(result.body, { status: result.status });
    } catch {
        return NextResponse.json(
            { error: "Failed to delete" },
            { status: 500 },
        );
    }
}
