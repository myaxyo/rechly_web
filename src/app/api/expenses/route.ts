import { NextRequest, NextResponse } from "next/server";
import { Query } from "node-appwrite";
import {
    createSessionClient,
    createAdminClient,
    DATABASE_ID,
    COLLECTIONS,
} from "@/lib/appwrite-server";
import { isCollectionNotFound } from "@/lib/appwrite-errors";
import { createExpense } from "@/lib/server/expenseWrite";

export async function GET() {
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

        const res = await databases.listDocuments(
            DATABASE_ID,
            COLLECTIONS.EXPENSES,
            [
                Query.equal("userId", user.$id),
                Query.orderDesc("date"),
                Query.limit(1000),
            ],
        );

        const expenses = res.documents.map((doc) => ({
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
        }));

        return NextResponse.json(expenses);
    } catch (error) {
        console.error("Error fetching expenses:", error);
        if (isCollectionNotFound(error)) {
            return NextResponse.json([]);
        }
        return NextResponse.json(
            { error: "Failed to fetch expenses" },
            { status: 500 },
        );
    }
}

export async function POST(request: NextRequest) {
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

        const result = await createExpense(backend, user.$id, body);
        return NextResponse.json(result.body, { status: result.status });
    } catch (error) {
        console.error("Error creating expense:", error);
        return NextResponse.json(
            { error: "Failed to create expense" },
            { status: 500 },
        );
    }
}
