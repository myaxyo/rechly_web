import { ID, Permission, Role, type Databases, type Storage } from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { isOwnReceiptFile, RECEIPTS_BUCKET } from "./receiptOwnership";

const DATABASE_ID = "rechly-db";
const EXPENSES = "expenses";

const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

/** The admin client, or the desktop compatibility layer. Callers authenticate first and pass the session user's id. */
export type ExpenseBackend = {
    databases: Pick<Databases, "createDocument" | "getDocument" | "updateDocument" | "deleteDocument">;
    storage: Pick<Storage, "createFile" | "getFile" | "getFileView" | "deleteFile">;
};

export type ExpenseResult = { status: number; body: Record<string, unknown> };

type ExpenseBody = Record<string, unknown>;

const notFound = (): ExpenseResult => ({ status: 404, body: { error: "Not found" } });
const invalidReceipt = (): ExpenseResult => ({ status: 400, body: { error: "Invalid receipt file" } });

export async function createExpense({ databases, storage }: ExpenseBackend, userId: string, body: ExpenseBody): Promise<ExpenseResult> {
    const receiptFileId = body.receipt_file_id || null;
    if (receiptFileId && !(await isOwnReceiptFile(storage, userId, receiptFileId))) return invalidReceipt();

    const amountNet = Number(body.amount_net) || 0;
    const vatRatePercent = Number(body.vat_rate_percent) ?? 19;
    const vatAmount = Number(body.vat_amount) ?? (amountNet * vatRatePercent) / 100;
    const amountGross = Number(body.amount_gross) ?? amountNet + vatAmount;

    const expenseId = ID.unique();
    await databases.createDocument(
        DATABASE_ID,
        EXPENSES,
        expenseId,
        {
            userId,
            date: body.date,
            vendorName: body.vendor_name,
            description: body.description || null,
            amountNet,
            vatAmount,
            amountGross,
            vatRatePercent,
            category: body.category || "other",
            paymentMethod: body.payment_method || "bank_transfer",
            receiptFileId,
            status: "pending",
        },
        [
            Permission.read(Role.user(userId)),
            Permission.update(Role.user(userId)),
            Permission.delete(Role.user(userId)),
        ],
    );
    return { status: 200, body: { id: expenseId } };
}

export async function updateExpense({ databases, storage }: ExpenseBackend, userId: string, id: string, body: ExpenseBody): Promise<ExpenseResult> {
    const doc = await databases.getDocument(DATABASE_ID, EXPENSES, id);
    if (doc.userId !== userId) return notFound();

    const updates: Record<string, unknown> = {};
    if (body.date !== undefined) updates.date = body.date;
    if (body.vendor_name !== undefined) updates.vendorName = body.vendor_name;
    if (body.description !== undefined) updates.description = body.description;
    if (body.amount_net !== undefined) updates.amountNet = Number(body.amount_net);
    if (body.vat_amount !== undefined) updates.vatAmount = Number(body.vat_amount);
    if (body.amount_gross !== undefined) updates.amountGross = Number(body.amount_gross);
    if (body.vat_rate_percent !== undefined) updates.vatRatePercent = Number(body.vat_rate_percent);
    if (body.category !== undefined) updates.category = body.category;
    if (body.payment_method !== undefined) updates.paymentMethod = body.payment_method;
    // A reference that stays as stored is not written again, so an expense whose file is
    // gone can still be edited; delete and the receipt link check the file on their own.
    if (body.receipt_file_id !== undefined && body.receipt_file_id !== doc.receiptFileId) {
        const receiptFileId = body.receipt_file_id || null;
        if (receiptFileId && !(await isOwnReceiptFile(storage, userId, receiptFileId))) return invalidReceipt();
        updates.receiptFileId = receiptFileId;
    }
    if (body.status !== undefined) updates.status = body.status;

    await databases.updateDocument(DATABASE_ID, EXPENSES, id, updates);
    return { status: 200, body: { ok: true } };
}

export async function deleteExpense({ databases, storage }: ExpenseBackend, userId: string, id: string): Promise<ExpenseResult> {
    const doc = await databases.getDocument(DATABASE_ID, EXPENSES, id);
    if (doc.userId !== userId) return notFound();

    // The stored reference is not trusted: a file of another account stays where it is.
    if (doc.receiptFileId && (await isOwnReceiptFile(storage, userId, doc.receiptFileId))) {
        try {
            await storage.deleteFile(RECEIPTS_BUCKET, doc.receiptFileId);
        } catch {
            // File may already be deleted
        }
    }

    await databases.deleteDocument(DATABASE_ID, EXPENSES, id);
    return { status: 200, body: { ok: true } };
}

export async function uploadExpenseReceipt({ databases, storage }: ExpenseBackend, userId: string, id: string, file: File | null): Promise<ExpenseResult> {
    const doc = await databases.getDocument(DATABASE_ID, EXPENSES, id);
    if (doc.userId !== userId) return notFound();

    if (!file) return { status: 400, body: { error: "No file provided" } };
    if (file.size > RECEIPT_MAX_BYTES) return { status: 413, body: { error: "File too large (max 10MB)" } };
    if (!RECEIPT_TYPES.includes(file.type)) return { status: 415, body: { error: "Invalid file type" } };

    const fileId = ID.unique();
    await storage.createFile(
        RECEIPTS_BUCKET,
        fileId,
        InputFile.fromBuffer(Buffer.from(await file.arrayBuffer()), file.name),
        [Permission.read(Role.user(userId)), Permission.delete(Role.user(userId))],
    );
    await databases.updateDocument(DATABASE_ID, EXPENSES, id, { receiptFileId: fileId });
    return { status: 200, body: { fileId } };
}

export async function getExpenseReceiptLink({ databases, storage }: ExpenseBackend, userId: string, id: string): Promise<ExpenseResult> {
    const doc = await databases.getDocument(DATABASE_ID, EXPENSES, id);
    if (doc.userId !== userId) return notFound();
    if (!doc.receiptFileId || !(await isOwnReceiptFile(storage, userId, doc.receiptFileId))) {
        return { status: 404, body: { error: "No receipt" } };
    }

    const fileView = storage.getFileView(RECEIPTS_BUCKET, doc.receiptFileId);
    return { status: 200, body: { url: fileView.toString() } };
}
