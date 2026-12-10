import test from "node:test";
import assert from "node:assert/strict";
import {
    clearInvoiceDraft,
    hasDraftContent,
    loadInvoiceDraft,
    saveInvoiceDraft,
    type StoredInvoiceDraft,
} from "../src/lib/invoiceDraftStorage";

function memoryStorage() {
    const data = new Map<string, string>();
    return {
        data,
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => void data.set(key, value),
        removeItem: (key: string) => void data.delete(key),
    };
}

const draft: StoredInvoiceDraft = {
    version: 1,
    savedAt: "2026-03-15T10:00:00.000Z",
    step: 1,
    clientId: "client-1",
    priceMode: "gross",
    notes: "Danke",
    lineItems: [
        {
            key: "a",
            description: "Beratung",
            quantity: 2,
            unit_of_measure: "Std.",
            price: 90,
            tax_rate_percent: 19,
            discount_percent: 0,
        },
    ],
};

test("a saved draft is returned unchanged", () => {
    const storage = memoryStorage();
    saveInvoiceDraft(storage, "user-1", draft);
    assert.deepEqual(loadInvoiceDraft(storage, "user-1"), draft);
});

test("drafts are kept per user", () => {
    const storage = memoryStorage();
    saveInvoiceDraft(storage, "user-1", draft);
    assert.equal(loadInvoiceDraft(storage, "user-2"), null);
});

test("clearing removes the draft", () => {
    const storage = memoryStorage();
    saveInvoiceDraft(storage, "user-1", draft);
    clearInvoiceDraft(storage, "user-1");
    assert.equal(loadInvoiceDraft(storage, "user-1"), null);
    assert.equal(storage.data.size, 0);
});

test("broken or outdated entries are ignored", () => {
    const storage = memoryStorage();
    const key = "rechly:invoice-draft:user-1";
    storage.setItem(key, "{not json");
    assert.equal(loadInvoiceDraft(storage, "user-1"), null);
    storage.setItem(key, JSON.stringify({ ...draft, version: 2 }));
    assert.equal(loadInvoiceDraft(storage, "user-1"), null);
    storage.setItem(key, JSON.stringify({ ...draft, lineItems: [{ key: "a" }] }));
    assert.equal(loadInvoiceDraft(storage, "user-1"), null);
});

test("an empty form is not treated as a draft", () => {
    const storage = memoryStorage();
    saveInvoiceDraft(storage, "user-1", { ...draft, clientId: undefined, lineItems: [] });
    assert.equal(loadInvoiceDraft(storage, "user-1"), null);
    assert.equal(hasDraftContent({ clientId: undefined, lineItems: [] }), false);
    assert.equal(hasDraftContent({ clientId: "client-1", lineItems: [] }), true);
});

test("the step is limited to the editable steps", () => {
    const storage = memoryStorage();
    saveInvoiceDraft(storage, "user-1", { ...draft, step: 7 });
    assert.equal(loadInvoiceDraft(storage, "user-1")?.step, 2);
});

test("an unavailable storage never throws", () => {
    const broken = {
        getItem: () => { throw new Error("denied"); },
        setItem: () => { throw new Error("denied"); },
        removeItem: () => { throw new Error("denied"); },
    };
    assert.doesNotThrow(() => saveInvoiceDraft(broken, "user-1", draft));
    assert.doesNotThrow(() => clearInvoiceDraft(broken, "user-1"));
    assert.equal(loadInvoiceDraft(broken, "user-1"), null);
});
