import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
    createExpense,
    deleteExpense,
    getExpenseReceipt,
    updateExpense,
    uploadExpenseReceipt,
    type ExpenseBackend,
} from "../src/lib/server/expenseWrite";

process.env.RECHLY_DATA_DIR = mkdtempSync(join(tmpdir(), "rechly-receipts-"));

type StoredDocument = Record<string, unknown> & { $id: string };
type StoredFile = { $id: string; name: string; sizeOriginal: number; $permissions: string[]; bytes: Uint8Array };

/** In-memory stand-in for the Appwrite admin client: it sees every tenant's data. */
function appwrite() {
    const documents = new Map<string, StoredDocument>();
    const files = new Map<string, StoredFile>();
    const storageCalls: string[] = [];
    let storageDown = false;
    let downloadError: Error | null = null;
    const missing = (type: string) => Object.assign(new Error("not found"), { code: 404, type });
    const outage = () => Object.assign(new Error("storage unavailable"), { code: 503 });
    const content = (id: string): ArrayBuffer => {
        const file = files.get(id);
        if (!file) throw missing("storage_file_not_found");
        return file.bytes.slice().buffer;
    };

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
                const stored = { $id: id, name: file.name, sizeOriginal: file.size, $permissions: permissions, bytes: new Uint8Array(await file.arrayBuffer()) };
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
            // As in node-appwrite 21: both calls fetch the file with the admin key and resolve
            // to its bytes. Neither returns a URL.
            async getFileView(_bucket: string, id: string) {
                storageCalls.push(`view ${id}`);
                return content(id);
            },
            async getFileDownload(_bucket: string, id: string) {
                storageCalls.push(`download ${id}`);
                if (downloadError) throw downloadError;
                return content(id);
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
        /** The next downloads fail with `code`; the ownership check keeps working. */
        failDownloads(code: number) {
            downloadError = Object.assign(new Error("download failed"), { code });
        },
    };
}

const expenseBody = { date: "2026-12-01", vendor_name: "Bürobedarf GmbH", amount_net: 100, vat_amount: 19, amount_gross: 119, vat_rate_percent: 19 };
const PDF_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a];
const pdf = () => new File([new Uint8Array(PDF_BYTES)], "beleg.pdf", { type: "application/pdf" });

/** An expense of `userId` with a receipt uploaded through the regular upload path. */
async function expenseWithReceipt(backend: ExpenseBackend, userId: string, file: File = pdf()) {
    const created = await createExpense(backend, userId, expenseBody);
    assert.equal(created.status, 200);
    const expenseId = created.body.id as string;
    const uploaded = await uploadExpenseReceipt(backend, userId, expenseId, file);
    assert.equal(uploaded.status, 200);
    return { expenseId, fileId: uploaded.body.fileId as string };
}

/** The file a receipt request answered with; fails when it answered with JSON instead. */
function served(result: Awaited<ReturnType<typeof getExpenseReceipt>>) {
    assert.equal(result.status, 200);
    assert.ok("file" in result, `expected file bytes, got ${JSON.stringify(result)}`);
    return { bytes: [...new Uint8Array(result.file.data)], headers: new Headers(result.file.headers) };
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

test("the receipt of an expense that carries another user's file id is not served", async () => {
    const fixture = appwrite();
    const foreign = await expenseWithReceipt(fixture.backend, "user-b");
    fixture.documents.set("legacy", { $id: "legacy", userId: "user-a", receiptFileId: foreign.fileId });

    const result = await getExpenseReceipt(fixture.backend, "user-a", "legacy");

    assert.equal(result.status, 404);
    assert.ok(!("file" in result));
    assert.ok(!fixture.storageCalls.includes(`download ${foreign.fileId}`));
    assert.ok(!fixture.storageCalls.includes(`view ${foreign.fileId}`));
});

test("another user's expense is not found for update, delete, upload or receipt download", async () => {
    const fixture = appwrite();
    const foreign = await expenseWithReceipt(fixture.backend, "user-b");

    assert.equal((await updateExpense(fixture.backend, "user-a", foreign.expenseId, { vendor_name: "x" })).status, 404);
    assert.equal((await deleteExpense(fixture.backend, "user-a", foreign.expenseId)).status, 404);
    assert.equal((await uploadExpenseReceipt(fixture.backend, "user-a", foreign.expenseId, pdf())).status, 404);
    assert.equal((await getExpenseReceipt(fixture.backend, "user-a", foreign.expenseId)).status, 404);
    assert.equal(fixture.documents.get(foreign.expenseId)!.vendorName, expenseBody.vendor_name);
    assert.equal(fixture.files.has(foreign.fileId), true);
    assert.ok(!fixture.storageCalls.includes(`download ${foreign.fileId}`));
});

test("a user's own uploaded receipt can be attached, downloaded and is deleted with the expense", async () => {
    const fixture = appwrite();
    const own = await expenseWithReceipt(fixture.backend, "user-a");

    // Attach on create and on update.
    const second = await createExpense(fixture.backend, "user-a", { ...expenseBody, receipt_file_id: own.fileId });
    assert.equal(second.status, 200);
    assert.equal(fixture.documents.get(second.body.id as string)!.receiptFileId, own.fileId);
    const third = await createExpense(fixture.backend, "user-a", expenseBody);
    assert.equal((await updateExpense(fixture.backend, "user-a", third.body.id as string, { receipt_file_id: own.fileId })).status, 200);
    assert.equal(fixture.documents.get(third.body.id as string)!.receiptFileId, own.fileId);

    // Download: the stored bytes, never a storage URL.
    const receipt = served(await getExpenseReceipt(fixture.backend, "user-a", own.expenseId));
    assert.deepEqual(receipt.bytes, PDF_BYTES);
    assert.ok(!fixture.storageCalls.includes(`view ${own.fileId}`));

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

test("a receipt download is an attachment with the file's type, its length and no caching", async () => {
    const fixture = appwrite();
    const own = await expenseWithReceipt(fixture.backend, "user-a");

    const receipt = served(await getExpenseReceipt(fixture.backend, "user-a", own.expenseId));

    assert.equal(receipt.headers.get("content-type"), "application/pdf");
    assert.equal(receipt.headers.get("content-disposition"), `attachment; filename="receipt-${own.expenseId}.pdf"; filename*=UTF-8''receipt-${own.expenseId}.pdf`);
    assert.equal(receipt.headers.get("content-length"), String(PDF_BYTES.length));
    assert.equal(receipt.headers.get("x-content-type-options"), "nosniff");
    assert.equal(receipt.headers.get("cache-control"), "private, no-store");
});

test("the receipt's type is read from its bytes; anything else is served as an opaque download", async () => {
    const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
    const cases: Array<{ bytes: number[]; type: string; extension: string }> = [
        { bytes: [0xff, 0xd8, 0xff, 0xe0, 0, 0x10], type: "image/jpeg", extension: "jpg" },
        { bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0], type: "image/png", extension: "png" },
        { bytes: [...ascii("RIFF"), 4, 0, 0, 0, ...ascii("WEBPVP8 ")], type: "image/webp", extension: "webp" },
        { bytes: [0, 0, 0, 0x18, ...ascii("ftypheic"), 0, 0, 0, 0, ...ascii("mif1heic")], type: "image/heic", extension: "heic" },
        { bytes: [0, 0, 0, 0x18, ...ascii("ftypmif1"), 0, 0, 0, 0, ...ascii("mif1heic")], type: "image/heic", extension: "heic" },
        // Uploaded with a declared image type: the declaration is not what gets served.
        { bytes: ascii("<!doctype html><script>alert(1)</script>"), type: "application/octet-stream", extension: "bin" },
        { bytes: ascii("RIFF\x04\x00\x00\x00WAVEfmt "), type: "application/octet-stream", extension: "bin" },
        { bytes: [0, 0, 0, 0x18, ...ascii("ftypisom"), 0, 0, 0, 0, ...ascii("isommp41")], type: "application/octet-stream", extension: "bin" },
        { bytes: [0x25, 0x50], type: "application/octet-stream", extension: "bin" },
    ];
    const fixture = appwrite();

    for (const { bytes, type, extension } of cases) {
        const own = await expenseWithReceipt(fixture.backend, "user-a", new File([new Uint8Array(bytes)], "upload.png", { type: "image/png" }));
        const receipt = served(await getExpenseReceipt(fixture.backend, "user-a", own.expenseId));
        assert.deepEqual(receipt.bytes, bytes);
        assert.equal(receipt.headers.get("content-type"), type, JSON.stringify(bytes));
        assert.match(receipt.headers.get("content-disposition")!, new RegExp(`^attachment; filename="receipt-${own.expenseId}\\.${extension}";`));
    }
});

test("an unknown expense, and an expense without a receipt, answer 404 without a download", async () => {
    const fixture = appwrite();
    const created = await createExpense(fixture.backend, "user-a", expenseBody);
    fixture.storageCalls.length = 0;

    const unknown = await getExpenseReceipt(fixture.backend, "user-a", "no-such-expense");
    const bare = await getExpenseReceipt(fixture.backend, "user-a", created.body.id as string);

    assert.deepEqual(unknown, { status: 404, body: { error: "Not found" } });
    assert.deepEqual(bare, { status: 404, body: { error: "No receipt" } });
    assert.deepEqual(fixture.storageCalls, []);
});

test("a receipt file that is gone answers 404", async () => {
    const fixture = appwrite();
    const own = await expenseWithReceipt(fixture.backend, "user-a");

    // Removed after the ownership check found it.
    fixture.failDownloads(404);
    assert.deepEqual(await getExpenseReceipt(fixture.backend, "user-a", own.expenseId), { status: 404, body: { error: "No receipt" } });

    // Removed before the request.
    fixture.files.delete(own.fileId);
    assert.deepEqual(await getExpenseReceipt(fixture.backend, "user-a", own.expenseId), { status: 404, body: { error: "No receipt" } });
});

test("a failed receipt download fails the request; it is not reported as a missing receipt", async () => {
    const fixture = appwrite();
    const own = await expenseWithReceipt(fixture.backend, "user-a");

    fixture.failDownloads(503);
    await assert.rejects(getExpenseReceipt(fixture.backend, "user-a", own.expenseId), { code: 503 });

    fixture.setStorageDown(true);
    await assert.rejects(getExpenseReceipt(fixture.backend, "user-a", own.expenseId), { code: 503 });
});

test("desktop mode: the single local user passes the ownership check for attach, download and delete", async () => {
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

    // The same answer as on hosted Appwrite: the bytes and their headers, no file: URL.
    const receipt = served(await getExpenseReceipt(backend, userId, own.expenseId));
    assert.deepEqual(receipt.bytes, PDF_BYTES);
    assert.equal(receipt.headers.get("content-type"), "application/pdf");
    assert.equal(receipt.headers.get("content-disposition"), `attachment; filename="receipt-${own.expenseId}.pdf"; filename*=UTF-8''receipt-${own.expenseId}.pdf`);
    assert.equal((await getExpenseReceipt(backend, userId, third.body.id as string)).status, 200);
    assert.equal((await getExpenseReceipt(backend, userId, "no-such-expense")).status, 404);

    assert.equal((await createExpense(backend, userId, { ...expenseBody, receipt_file_id: "never-uploaded" })).status, 400);
    assert.equal((await createExpense(backend, userId, { ...expenseBody, receipt_file_id: "../rechly.db" })).status, 400);

    assert.equal((await deleteExpense(backend, userId, own.expenseId)).status, 200);
    assert.equal(onDisk(own.fileId), false);
});
