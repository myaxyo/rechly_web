import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";
import {
    ClientUpdateError,
    buildClientUpdatePayload,
    clientFailure,
    mapClientDocument,
    updateClientRecord,
    type ClientDatabase,
    type ClientDocument,
} from "../src/lib/server/clientWrite";
import { updateClient } from "../src/lib/clientService";
import { ApiError } from "../src/lib/apiClient";
import { ClientMetadataUnavailableError } from "../src/lib/server/clientMetadata";
import { IdentifierValidationError } from "../src/lib/eRechnung/identifiers";

function makeExistingDoc(overrides: Partial<ClientDocument> = {}): ClientDocument {
    return {
        $id: "client-1",
        $collectionId: "clients",
        $databaseId: "rechly-db",
        $createdAt: "2026-08-01T10:00:00.000Z",
        $updatedAt: "2026-08-01T10:00:00.000Z",
        $permissions: [],
        $sequence: 1,
        userId: "user-1",
        clientType: "person",
        name: "Max Mustermann",
        contactPerson: "Erika Mustermann",
        addressLine1: "Musterstraße 1",
        addressLine2: "2. OG",
        postalCode: "10115",
        city: "Berlin",
        country: "Deutschland",
        email: "max@example.invalid",
        phone: "+49 30 123456",
        vatId: "DE123456789",
        taxNumber: "12/345/67890",
        leitwegId: "991-12345-03",
        registrationDate: "2026-08-01T10:00:00.000Z",
        status: "active",
        eInvoiceData: JSON.stringify({
            buyer_identifier: { value: "4006381333931", scheme: "0088" },
        }),
        ...overrides,
    };
}

function makeMockDb(
    existing: ClientDocument,
    onUpdate?: (data: Record<string, unknown>) => Promise<ClientDocument> | ClientDocument,
) {
    let lastPayload: Record<string, unknown> | undefined;
    let updateCalls = 0;
    const stored: ClientDocument = { ...existing };
    const db = {
        async getDocument(_dbId: string, _colId: string, id: string) {
            if (id !== existing.$id) {
                throw Object.assign(new Error("Document not found"), { code: 404 });
            }
            return { ...stored };
        },
        async updateDocument(
            _dbId: string,
            _colId: string,
            _id: string,
            data: Record<string, unknown>,
        ) {
            updateCalls++;
            lastPayload = { ...data };
            if (onUpdate) {
                return await onUpdate(lastPayload);
            }
            // Enforce Appwrite clients schema: registrationDate is required datetime (non-null)
            if (Object.hasOwn(lastPayload, "registrationDate") && !lastPayload.registrationDate) {
                throw Object.assign(
                    new Error('Invalid document structure: Attribute "registrationDate" has invalid type.'),
                    { code: 400 },
                );
            }
            Object.assign(stored, lastPayload, { $updatedAt: "2026-12-04T12:00:00.000Z" });
            return { ...stored };
        },
        async getAttribute() {
            throw Object.assign(new Error("not found"), { code: 404 });
        },
        async createStringAttribute() {
            return {};
        },
    } as unknown as ClientDatabase;
    return {
        db,
        getLastPayload: () => lastPayload,
        getUpdateCalls: () => updateCalls,
        stored,
    };
}

test("partial update preserves untouched fields including person clientType, email, status, registrationDate, and eInvoiceData", async () => {
    const existing = makeExistingDoc({ clientType: "person", status: "inactive" });
    const mockDb = makeMockDb(existing);

    const updated = await updateClientRecord(mockDb.db, "user-1", "client-1", {
        name: "Max Mustermann Neu",
    });

    assert.equal(mockDb.getUpdateCalls(), 1);
    assert.deepEqual(mockDb.getLastPayload(), { name: "Max Mustermann Neu" });
    assert.equal(updated.name, "Max Mustermann Neu");
    assert.equal(updated.client_type, "person");
    assert.equal(updated.email, "max@example.invalid");
    assert.equal(updated.phone, "+49 30 123456");
    assert.equal(updated.status, "inactive");
    assert.equal(updated.registration_date, "2026-08-01T10:00:00.000Z");
    assert.equal(updated.e_invoice?.buyer_identifier?.value, "4006381333931");
});

test("full form update without registration_date never sends registrationDate: null and backfills when legacy doc lacks it", async () => {
    const existing = makeExistingDoc();
    const mockDb = makeMockDb(existing);

    await updateClientRecord(mockDb.db, "user-1", "client-1", {
        client_type: "person",
        name: "Max Mustermann",
        address_line1: "Neue Straße 5",
        postal_code: "10117",
        city: "Berlin",
        country: "Deutschland",
        email: "max@example.invalid",
    });

    const payload = mockDb.getLastPayload()!;
    assert.equal(Object.hasOwn(payload, "registrationDate"), false);
    assert.equal(payload.clientType, "person");

    // Legacy document missing registrationDate gets backfilled with $createdAt
    const legacyExisting = makeExistingDoc({ registrationDate: undefined });
    const legacyMock = makeMockDb(legacyExisting);
    await updateClientRecord(legacyMock.db, "user-1", "client-1", {
        name: "Legacy Kunde",
        registration_date: "",
    });
    assert.equal(legacyMock.getLastPayload()!.registrationDate, "2026-08-01T10:00:00.000Z");
});

test("empty optional strings normalize to null so Appwrite optional/email attributes accept them", async () => {
    const existing = makeExistingDoc();
    const mockDb = makeMockDb(existing);

    const updated = await updateClientRecord(mockDb.db, "user-1", "client-1", {
        email: "",
        phone: "   ",
        contact_person: "",
        address_line2: "",
        vat_id: "",
        tax_number: "",
        leitweg_id: "",
    });

    assert.deepEqual(mockDb.getLastPayload(), {
        email: null,
        phone: null,
        contactPerson: null,
        addressLine2: null,
        vatId: null,
        taxNumber: null,
        leitwegId: null,
    });
    assert.equal(updated.email, undefined);
    assert.equal(updated.phone, undefined);
});

test("validates required fields, max lengths, client_type, status, email, and e_invoice with clear German 400 errors", () => {
    const existing = makeExistingDoc();

    assert.throws(
        () => buildClientUpdatePayload({ name: "   " }, existing),
        (err: unknown) =>
            err instanceof ClientUpdateError &&
            err.status === 400 &&
            err.field === "name" &&
            /Name|Firmenname/i.test(err.message),
    );

    assert.throws(
        () => buildClientUpdatePayload({ phone: "1".repeat(49) }, existing),
        (err: unknown) =>
            err instanceof ClientUpdateError &&
            err.status === 400 &&
            err.field === "phone" &&
            err.message.includes("48"),
    );

    assert.throws(
        () => buildClientUpdatePayload({ vat_id: "DE" + "1".repeat(31) }, existing),
        (err: unknown) =>
            err instanceof ClientUpdateError &&
            err.status === 400 &&
            err.field === "vat_id" &&
            err.message.includes("32"),
    );

    assert.throws(
        () => buildClientUpdatePayload({ client_type: "invalid_type" }, existing),
        (err: unknown) =>
            err instanceof ClientUpdateError &&
            err.status === 400 &&
            err.field === "client_type",
    );

    assert.throws(
        () => buildClientUpdatePayload({ status: "deleted" }, existing),
        (err: unknown) =>
            err instanceof ClientUpdateError &&
            err.status === 400 &&
            err.field === "status",
    );

    assert.throws(
        () => buildClientUpdatePayload({ email: "not-an-email" }, existing),
        (err: unknown) =>
            err instanceof ClientUpdateError &&
            err.status === 400 &&
            err.field === "email",
    );

    assert.throws(
        () =>
            buildClientUpdatePayload(
                { e_invoice: { buyer_identifier: { value: "123", scheme: "0088" } } },
                existing,
            ),
        IdentifierValidationError,
    );
});

test("Appwrite 400 validation errors map to HTTP 400 with field-specific German messages without leaking secrets", () => {
    const emailErr = clientFailure(
        Object.assign(
            new Error(
                'Invalid document structure: Attribute "email" has invalid type. Secret token=xyz123',
            ),
            { code: 400, type: "document_invalid_structure" },
        ),
    );
    assert.equal(emailErr.status, 400);
    assert.equal(emailErr.field, "email");
    assert.match(emailErr.message, /E-Mail/i);
    assert.ok(!emailErr.message.includes("xyz123"));

    const phoneErr = clientFailure(
        Object.assign(
            new Error('Invalid document structure: Attribute "phone" must be no longer than 48 chars'),
            { code: 400 },
        ),
    );
    assert.equal(phoneErr.status, 400);
    assert.equal(phoneErr.field, "phone");
    assert.match(phoneErr.message, /Telefon/i);

    const generic400 = clientFailure(
        Object.assign(new Error("Invalid document structure: unexpected raw detail"), { code: 400 }),
    );
    assert.equal(generic400.status, 400);
    assert.ok(!generic400.message.includes("unexpected raw detail"));

    const metaErr = clientFailure(new ClientMetadataUnavailableError());
    assert.equal(metaErr.status, 503);

    const idErr = clientFailure(new IdentifierValidationError("GLN ungültig"));
    assert.equal(idErr.status, 400);
    assert.equal(idErr.message, "GLN ungültig");
});

test("legacy Appwrite schema missing clientType retries company update cleanly and surfaces clear error for person", async () => {
    const unknownClientType = () =>
        Object.assign(new Error('Invalid document structure: Unknown attribute: "clientType"'), {
            code: 400,
        });

    const existing = makeExistingDoc({ clientType: undefined });
    const mockCompany = makeMockDb(existing, (payload) => {
        if (Object.hasOwn(payload, "clientType")) throw unknownClientType();
        return { ...existing, ...payload };
    });

    const res = await updateClientRecord(mockCompany.db, "user-1", "client-1", {
        client_type: "company",
        name: "Firma GmbH",
    });
    assert.equal(res.name, "Firma GmbH");
    assert.equal(mockCompany.getUpdateCalls(), 2);

    const mockPerson = makeMockDb(existing, (payload) => {
        if (Object.hasOwn(payload, "clientType")) throw unknownClientType();
        return { ...existing, ...payload };
    });
    await assert.rejects(
        () =>
            updateClientRecord(mockPerson.db, "user-1", "client-1", {
                client_type: "person",
                name: "Privatperson",
            }),
        (err: unknown) => {
            const mapped = clientFailure(err);
            assert.equal(mapped.status, 503);
            assert.equal(mapped.field, "client_type");
            return true;
        },
    );
});

test("ownership mismatch rejects with 404 before any write", async () => {
    const existing = makeExistingDoc({ userId: "other-user" });
    const mockDb = makeMockDb(existing);

    await assert.rejects(
        () => updateClientRecord(mockDb.db, "user-1", "client-1", { name: "Hijack" }),
        (err: unknown) => err instanceof ClientUpdateError && err.status === 404,
    );
    assert.equal(mockDb.getUpdateCalls(), 0);
});

test("mapClientDocument always includes client_type (including for GET single client)", () => {
    const mapped = mapClientDocument(makeExistingDoc({ clientType: "person" }));
    assert.equal(mapped.client_type, "person");
});

test("updateClient surfaces server German error message instead of generic Failed to update client", async () => {
    const origFetch = globalThis.fetch;
    mock.method(globalThis, "fetch", async () =>
        new Response(
            JSON.stringify({
                error: "Telefonnummer: Höchstens 48 Zeichen erlaubt.",
            }),
            { status: 400, headers: { "Content-Type": "application/json" } },
        ),
    );
    try {
        await assert.rejects(
            () => updateClient("client-1", { phone: "1".repeat(60) }),
            (err: unknown) => {
                assert.ok(err instanceof ApiError);
                assert.equal(err.status, 400);
                assert.equal(err.message, "Telefonnummer: Höchstens 48 Zeichen erlaubt.");
                return true;
            },
        );
    } finally {
        globalThis.fetch = origFetch;
    }
});
