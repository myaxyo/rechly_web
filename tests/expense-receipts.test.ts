import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
    createExpense,
    deleteExpense,
    getExpenseReceiptLink,
    updateExpense,
    uploadExpenseReceipt,
    type ExpenseBackend,
} from "../src/lib/server/expenseWrite";

process.env.RECHLY_DATA_DIR = mkdtempSync(join(tmpdir(), "rechly-receipts-"));

type StoredDocument = Record<string, unknown> & { $id: string };
type StoredFile = { $id: string; name: string; sizeOriginal: number; $permissions: string[] };

/** In-memory stand-in for the Appwrite admin client: it sees every tenant's data. */
function appwrite() {
    const documents = new Map<string, StoredDocument>();
    const files = new Map<string, StoredFile>();
    const storageCalls: string[] = [];
    let storageDown = false;
    const missing = (type: string) => Object.assign(new Error("not found"), { code: 404, type });
    const outage = () => Object.assign(new Error("storage unavailable"), { code: 503 });

    const backend = {
        databases: {
            async createDocument(_db: string, _collection: string, id: string, data: Record<string, unknown>, permissions: string[] = []) {
                const document = { ...data, $id: id, $permissions: permissions };
                documents.set(id, document);
                return document;
            },
            async getDocument(_db: string, _collection: string, id: string) {
                const document = documents.get(id);
                if (!document) throw missing("document_not_found");
                return document;
            },
            async updateDocument(_db: string, _collection: string, id: string, data: Record<string, unknown>) {
                const document = documents.get(id);
                if (!document) throw missing("document_not_found");
                Object.assign(document, data);
                return document;
            },
            async deleteDocument(_db: string, _collection: string, id: string) {
                documents.delete(id);
                return {};
            },
        },
        storage: {
            async createFile(_bucket: string, id: string, file: File, permissions: string[] = []) {
                storageCalls.push(`create ${id}`);
                const stored = { $id: id, name: file.name, sizeOriginal: file.size, $permissions: permissions };
                files.set(id, stored);
                return stored;
            },
            async getFile(_bucket: string, id: string) {
                storageCalls.push(`get ${id}`);
                if (storageDown) throw outage();
                const file = files.get(id);
                if (!file) throw missing("storage_file_not_found");
                return file;
            },
            getFileView(_bucket: string, id: string) {
                storageCalls.push(`view ${id}`);
                return new URL(`https://storage.invalid/receipts/${id}/view`);
            },
            async deleteFile(_bucket: string, id: string) {
                storageCalls.push(`delete ${id}`);
                if (!files.delete(id)) throw missing("storage_file_not_found");
                return {};
            },
        },
    };
    return {
        backend: backend as unknown as ExpenseBackend,
        documents,
        files,
        storageCalls,
        setStorageDown(value: boolean) {
            storageDown = value;
        },
    };
}

const expenseBody = { date: "2026-12-01", vendor_name: "Bürobedarf GmbH", amount_net: 100, vat_amount: 19, amount_gross: 119, vat_rate_percent: 19 };
const pdf = () => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "beleg.pdf", { type: "application/pdf" });

/** An expense of `userId` with a receipt uploaded through the regular upload path. */
async function expenseWithReceipt(backend: ExpenseBackend, userId: string) {
    const created = await createExpense(backend, userId, expenseBody);
    assert.equal(created.status, 200);
    const expenseId = created.body.id as string;
    const uploaded = await uploadExpenseReceipt(backend, userId, expenseId, pdf());
    assert.equal(uploaded.status, 200);
    return { expenseId, fileId: uploaded.body.fileId as string };
}

test("creating an expense with another user's receipt file id is rejected", async () => {
    const fixture = appwrite();
    const foreign = await expenseWithReceipt(fixture.backend, "user-b");
    const before = fixture.documents.size;

    const result = await createExpense(fixture.backend, "user-a", { ...expenseBody, receipt_file_id: foreign.fileId });

    assert.equal(result.status, 400);
    assert.equal(fixture.documents.size, before);
});

test("creating an expense with an unknown receipt file id is rejected", async () => {
    const fixture = appwrite();

    const result = await createExpense(fixture.backend, "user-a", { ...expenseBody, receipt_file_id: "does-not-exist" });

    assert.equal(result.status, 400);
    assert.equal(fixture.documents.size, 0);
});

test("updating an expense to another user's receipt file id is rejected and changes nothing", async () => {
    const fixture = appwrite();
    const foreign = await expenseWithReceipt(fixture.backend, "user-b");
    const own = await expenseWithReceipt(fixture.backend, "user-a");

    const result = await updateExpense(fixture.backend, "user-a", own.expenseId, { vendor_name: "Geändert", receipt_file_id: foreign.fileId });

    assert.equal(result.status, 400);
    assert.equal(fixture.documents.get(own.expenseId)!.receiptFileId, own.fileId);
    assert.equal(fixture.documents.get(own.expenseId)!.vendorName, expenseBody.vendor_name);
});

test("a receipt file id that is not a plain id never reaches storage", async () => {
    const fixture = appwrite();
    const own = await createExpense(fixture.backend, "user-a", expenseBody);
    fixture.storageCalls.length = 0;

    for (const value of ["../../receipts", "a/b", "a?b=1", "a%2Fb", ".hidden", "x".repeat(37), 42, { $id: "x" }, ["x"]]) {
        const created = await createExpense(fixture.backend, "user-a", { ...expenseBody, receipt_file_id: value });
        assert.equal(created.status, 400, `POST ${JSON.stringify(value)}`);
        const updated = await updateExpense(fixture.backend, "user-a", own.body.id as string, { receipt_file_id: value });
        assert.equal(updated.status, 400, `PUT ${JSON.stringify(value)}`);
    }

    assert.deepEqual(fixture.storageCalls, []);
    assert.equal(fixture.documents.size, 1);
});

test("deleting an expense that carries another user's file id leaves that file in place", async () => {
    const fixture = appwrite();
    const foreign = await expenseWithReceipt(fixture.backend, "user-b");
    // A reference stored before the write check existed.
    fixture.documents.set("legacy", { $id: "legacy", userId: "user-a", receiptFileId: foreign.fileId });

    const result = await deleteExpense(fixture.backend, "user-a", "legacy");

    assert.equal(result.status, 200);
    assert.equal(fixture.documents.has("legacy"), false);
    assert.equal(fixture.files.has(foreign.fileId), true);
    assert.ok(!fixture.storageCalls.includes(`delete ${foreign.fileId}`));
});

test("deleting an expense that carries a path-shaped file id deletes the expense without touching storage", async () => {
    const fixture = appwrite();
    fixture.documents.set("legacy", { $id: "legacy", userId: "user-a", receiptFileId: "../../receipts" });

    const result = await deleteExpense(fixture.backend, "user-a", "legacy");

    assert.equal(result.status, 200);
    assert.equal(fixture.documents.has("legacy"), false);
    assert.deepEqual(fixture.storageCalls, []);
});

test("the receipt link of an expense that carries another user's file id is not served", async () => {
    const fixture = appwrite();
    const foreign = await expenseWithReceipt(fixture.backend, "user-b");
    fixture.documents.set("legacy", { $id: "legacy", userId: "user-a", receiptFileId: foreign.fileId });

    const result = await getExpenseReceiptLink(fixture.backend, "user-a", "legacy");

    assert.equal(result.status, 404);
    assert.ok(!fixture.storageCalls.includes(`view ${foreign.fileId}`));
});

test("another user's expense is not found for update, delete, upload or receipt link", async () => {
    const fixture = appwrite();
    const foreign = await expenseWithReceipt(fixture.backend, "user-b");

    assert.equal((await updateExpense(fixture.backend, "user-a", foreign.expenseId, { vendor_name: "x" })).status, 404);
    assert.equal((await deleteExpense(fixture.backend, "user-a", foreign.expenseId)).status, 404);
    assert.equal((await uploadExpenseReceipt(fixture.backend, "user-a", foreign.expenseId, pdf())).status, 404);
    assert.equal((await getExpenseReceiptLink(fixture.backend, "user-a", foreign.expenseId)).status, 404);
    assert.equal(fixture.documents.get(foreign.expenseId)!.vendorName, expenseBody.vendor_name);
    assert.equal(fixture.files.has(foreign.fileId), true);
});

test("a user's own uploaded receipt can be attached, linked and is deleted with the expense", async () => {
    const fixture = appwrite();
    const own = await expenseWithReceipt(fixture.backend, "user-a");

    // Attach on create and on update.
    const second = await createExpense(fixture.backend, "user-a", { ...expenseBody, receipt_file_id: own.fileId });
    assert.equal(second.status, 200);
    assert.equal(fixture.documents.get(second.body.id as string)!.receiptFileId, own.fileId);
    const third = await createExpense(fixture.backend, "user-a", expenseBody);
    assert.equal((await updateExpense(fixture.backend, "user-a", third.body.id as string, { receipt_file_id: own.fileId })).status, 200);
    assert.equal(fixture.documents.get(third.body.id as string)!.receiptFileId, own.fileId);

    // Download link.
    const link = await getExpenseReceiptLink(fixture.backend, "user-a", own.expenseId);
    assert.equal(link.status, 200);
    assert.match(String(link.body.url), new RegExp(own.fileId));

    // Delete removes the file and the expense.
    const deleted = await deleteExpense(fixture.backend, "user-a", own.expenseId);
    assert.equal(deleted.status, 200);
    assert.equal(fixture.files.has(own.fileId), false);
    assert.equal(fixture.documents.has(own.expenseId), false);
});

test("an update that repeats the stored receipt file id, or clears it, needs no storage lookup", async () => {
    const fixture = appwrite();
    const own = await expenseWithReceipt(fixture.backend, "user-a");
    // The file is gone, the reference is still stored: editing the expense must keep working.
    fixture.files.delete(own.fileId);
    fixture.storageCalls.length = 0;

    const repeated = await updateExpense(fixture.backend, "user-a", own.expenseId, { vendor_name: "Neu", receipt_file_id: own.fileId });
    assert.equal(repeated.status, 200);
    assert.equal(fixture.documents.get(own.expenseId)!.vendorName, "Neu");
    assert.equal(fixture.documents.get(own.expenseId)!.receiptFileId, own.fileId);

    const cleared = await updateExpense(fixture.backend, "user-a", own.expenseId, { receipt_file_id: null });
    assert.equal(cleared.status, 200);
    assert.equal(fixture.documents.get(own.expenseId)!.receiptFileId, null);
    assert.deepEqual(fixture.storageCalls, []);
});

test("an expense whose receipt file no longer exists can still be deleted", async () => {
    const fixture = appwrite();
    const own = await expenseWithReceipt(fixture.backend, "user-a");
    fixture.files.delete(own.fileId);

    const result = await deleteExpense(fixture.backend, "user-a", own.expenseId);

    assert.equal(result.status, 200);
    assert.equal(fixture.documents.has(own.expenseId), false);
});

test("a storage outage during the ownership check fails the request instead of guessing", async () => {
    const fixture = appwrite();
    const own = await expenseWithReceipt(fixture.backend, "user-a");
    fixture.setStorageDown(true);

    await assert.rejects(deleteExpense(fixture.backend, "user-a", own.expenseId));
    await assert.rejects(createExpense(fixture.backend, "user-a", { ...expenseBody, receipt_file_id: own.fileId }));

    assert.equal(fixture.documents.has(own.expenseId), true);
    assert.equal(fixture.files.has(own.fileId), true);
});

test("receipt uploads keep their type and size limits and grant the file to the uploader only", async () => {
    const fixture = appwrite();
    const created = await createExpense(fixture.backend, "user-a", expenseBody);
    const expenseId = created.body.id as string;

    assert.equal((await uploadExpenseReceipt(fixture.backend, "user-a", expenseId, null)).status, 400);
    assert.equal((await uploadExpenseReceipt(fixture.backend, "user-a", expenseId, new File(["x"], "a.exe", { type: "application/x-msdownload" }))).status, 415);
    const tooLarge = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf", { type: "application/pdf" });
    assert.equal((await uploadExpenseReceipt(fixture.backend, "user-a", expenseId, tooLarge)).status, 413);
    assert.equal(fixture.files.size, 0);

    const uploaded = await uploadExpenseReceipt(fixture.backend, "user-a", expenseId, pdf());
    assert.deepEqual(fixture.files.get(uploaded.body.fileId as string)!.$permissions, ['read("user:user-a")', 'delete("user:user-a")']);
});

test("desktop mode: the single local user passes the ownership check for attach, link and delete", async () => {
    const { getDesktopClients } = await import("../src/lib/desktop/appwrite-compat");
    const clients = getDesktopClients();
    const backend = clients as unknown as ExpenseBackend;
    const userId = (await clients.account.get()).$id;
    const onDisk = (fileId: string) => existsSync(join(process.env.RECHLY_DATA_DIR!, "receipts", fileId));

    const own = await expenseWithReceipt(backend, userId);
    assert.equal(onDisk(own.fileId), true);

    const second = await createExpense(backend, userId, { ...expenseBody, receipt_file_id: own.fileId });
    assert.equal(second.status, 200);
    const third = await createExpense(backend, userId, expenseBody);
    assert.equal((await updateExpense(backend, userId, third.body.id as string, { receipt_file_id: own.fileId })).status, 200);

    const link = await getExpenseReceiptLink(backend, userId, own.expenseId);
    assert.equal(link.status, 200);
    assert.match(String(link.body.url), new RegExp(`^file:.*${own.fileId}$`));

    assert.equal((await createExpense(backend, userId, { ...expenseBody, receipt_file_id: "never-uploaded" })).status, 400);
    assert.equal((await createExpense(backend, userId, { ...expenseBody, receipt_file_id: "../rechly.db" })).status, 400);

    assert.equal((await deleteExpense(backend, userId, own.expenseId)).status, 200);
    assert.equal(onDisk(own.fileId), false);
});
