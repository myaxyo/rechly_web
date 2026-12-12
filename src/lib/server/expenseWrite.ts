import { ID, Permission, Role, type Databases, type Storage } from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { buildAttachmentDisposition } from "../eRechnung/disposition";
import { isOwnReceiptFile, RECEIPTS_BUCKET } from "./receiptOwnership";

const DATABASE_ID = "rechly-db";
const EXPENSES = "expenses";

const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

/** The admin client, or the desktop compatibility layer. Callers authenticate first and pass the session user's id. */
export type ExpenseBackend = {
    databases: Pick<Databases, "createDocument" | "getDocument" | "updateDocument" | "deleteDocument">;
    storage: Pick<Storage, "createFile" | "getFile" | "getFileDownload" | "deleteFile">;
};

export type ExpenseResult = { status: number; body: Record<string, unknown> };

/** A receipt to send as the response body, with the headers that go with it. */
export type ExpenseReceiptFile = { status: 200; file: { data: ArrayBuffer; headers: Record<string, string> } };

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

const HEIC_BRANDS = ["heic", "heix", "heim", "heis", "hevc", "hevx"];

/**
 * The type a stored receipt is served as, read from its first bytes. Uploads are accepted
 * on the type the client declares, so neither that nor a stored name decides what a browser
 * is told. Only the types the upload accepts are named; the rest is an opaque download.
 */
function receiptType(bytes: Uint8Array): { contentType: string; extension: string } {
    const startsWith = (signature: number[], offset = 0) => signature.every((byte, index) => bytes[offset + index] === byte);
    const text = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

    if (startsWith([0x25, 0x50, 0x44, 0x46])) return { contentType: "application/pdf", extension: "pdf" };
    if (startsWith([0xff, 0xd8, 0xff])) return { contentType: "image/jpeg", extension: "jpg" };
    if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { contentType: "image/png", extension: "png" };
    if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return { contentType: "image/webp", extension: "webp" };
    if (text(4, 8) === "ftyp") {
        // Major brand at 8, compatible brands from 16 to the end of the box.
        const boxEnd = Math.min(new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0), bytes.length, 256);
        for (let offset = 8; offset + 4 <= boxEnd; offset += offset === 8 ? 8 : 4) {
            if (HEIC_BRANDS.includes(text(offset, offset + 4))) return { contentType: "image/heic", extension: "heic" };
        }
    }
    return { contentType: "application/octet-stream", extension: "bin" };
}

/**
 * The receipt file of an expense, for the response body. The bytes are read with the admin
 * client after the ownership check and sent by this server: a storage URL would only work
 * with the admin key on hosted Appwrite, and is a local path on the desktop.
 *
 * 404 for an expense or receipt that is missing or belongs to someone else. Any other
 * storage error is thrown.
 */
export async function getExpenseReceipt({ databases, storage }: ExpenseBackend, userId: string, id: string): Promise<ExpenseResult | ExpenseReceiptFile> {
    const noReceipt = (): ExpenseResult => ({ status: 404, body: { error: "No receipt" } });
    const isMissing = (error: unknown) => (error as { code?: unknown } | null)?.code === 404;

    let doc;
    try {
        doc = await databases.getDocument(DATABASE_ID, EXPENSES, id);
    } catch (error) {
        if (isMissing(error)) return notFound();
        throw error;
    }
    if (doc.userId !== userId) return notFound();
    if (!doc.receiptFileId || !(await isOwnReceiptFile(storage, userId, doc.receiptFileId))) return noReceipt();

    let data: ArrayBuffer;
    try {
        data = await storage.getFileDownload(RECEIPTS_BUCKET, doc.receiptFileId);
    } catch (error) {
        if (isMissing(error)) return noReceipt();
        throw error;
    }

    const { contentType, extension } = receiptType(new Uint8Array(data));
    return {
        status: 200,
        file: {
            data,
            headers: {
                "Content-Type": contentType,
                "Content-Length": String(data.byteLength),
                "Content-Disposition": buildAttachmentDisposition("receipt", id, extension),
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "private, no-store",
            },
        },
    };
}
