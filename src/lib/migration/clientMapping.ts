import { normalizeCountry } from "./parseUtils";
import type { MigrationClientType, NormalizedMigrationClient } from "./types";

export interface InvalidClientRow {
    /** 1-based row number (CSV line number when coming from CSV, or 1-based item index). */
    rowNumber: number;
    reason: string;
}

export type ClientValidationResult =
    | { valid: true; client: NormalizedMigrationClient }
    | { valid: false; reason: string };

export interface MappedClientsResult {
    clients: NormalizedMigrationClient[];
    invalidRows: InvalidClientRow[];
}

export interface MigrationClientInput extends Partial<NormalizedMigrationClient> {
    row_number?: number;
}

/** Appwrite `clients` collection string column sizes from appwrite.config.json. */
const CLIENT_FIELD_LIMITS = {
    name: 128,
    contactPerson: 128,
    addressLine1: 255,
    addressLine2: 255,
    postalCode: 32,
    city: 128,
    country: 128,
    email: 128,
    phone: 48,
    vatId: 32,
    taxNumber: 32,
    leitwegId: 32,
} as const;

function clampOptional(value: unknown, maxLen: number): string | undefined {
    const trimmed = String(value ?? "").trim();
    if (!trimmed) return undefined;
    return trimmed.slice(0, maxLen);
}

/**
 * Normalize client_type to the enum values accepted by Appwrite's `clients.clientType`
 * schema ("company" | "person"). Legacy/external values such as "b2b" or "b2g"
 * map cleanly to "company" instead of causing a 400 enum error.
 */
export function normalizeClientType(raw: unknown): MigrationClientType {
    const val = String(raw ?? "").trim().toLowerCase();
    if (
        val === "person" ||
        val === "b2c" ||
        val === "private" ||
        val === "privat" ||
        val === "privatperson"
    ) {
        return "person";
    }
    return "company";
}

/**
 * Single source of truth for validating and normalizing a migration client record.
 * Used by both CSV live preview and POST /api/migration/import so they can never disagree.
 * Only `name` is required; missing optional fields receive sane defaults.
 */
export function validateAndNormalizeMigrationClient(
    input: MigrationClientInput | Record<string, unknown>,
    rowNumber?: number,
): ClientValidationResult {
    const raw = (input ?? {}) as Record<string, unknown>;
    const name = clampOptional(raw.name, CLIENT_FIELD_LIMITS.name);

    if (!name) {
        const prefix = rowNumber !== undefined ? `Zeile ${rowNumber}: ` : "";
        return {
            valid: false,
            reason: `${prefix}Kundenname / Firma fehlt`,
        };
    }

    const addressLine1 =
        clampOptional(raw.address_line1, CLIENT_FIELD_LIMITS.addressLine1) || "—";
    const postalCode =
        clampOptional(raw.postal_code, CLIENT_FIELD_LIMITS.postalCode) || "00000";
    const city =
        clampOptional(raw.city, CLIENT_FIELD_LIMITS.city) || "Unbekannt";
    const country = normalizeCountry(raw.country).slice(
        0,
        CLIENT_FIELD_LIMITS.country,
    );

    return {
        valid: true,
        client: {
            name,
            contact_person: clampOptional(
                raw.contact_person,
                CLIENT_FIELD_LIMITS.contactPerson,
            ),
            client_type: normalizeClientType(raw.client_type),
            address_line1: addressLine1,
            address_line2: clampOptional(
                raw.address_line2,
                CLIENT_FIELD_LIMITS.addressLine2,
            ),
            postal_code: postalCode,
            city,
            country,
            email: clampOptional(raw.email, CLIENT_FIELD_LIMITS.email),
            phone: clampOptional(raw.phone, CLIENT_FIELD_LIMITS.phone),
            vat_id: clampOptional(raw.vat_id, CLIENT_FIELD_LIMITS.vatId),
            tax_number: clampOptional(
                raw.tax_number,
                CLIENT_FIELD_LIMITS.taxNumber,
            ),
            leitweg_id: clampOptional(
                raw.leitweg_id,
                CLIENT_FIELD_LIMITS.leitwegId,
            ),
            customer_number: clampOptional(raw.customer_number, 64),
        },
    };
}

function getMappedValue(
    row: Record<string, string>,
    mapping: Record<string, string>,
    key: string,
): string {
    const col = mapping[key];
    if (!col) return "";
    return String(row[col] ?? "").trim();
}

/**
 * Map raw CSV rows into validated clients plus structured per-row validation issues.
 */
export function mapRowsToClientsWithIssues(
    rows: Record<string, string>[],
    mapping: Record<string, string>,
): MappedClientsResult {
    const clients: NormalizedMigrationClient[] = [];
    const invalidRows: InvalidClientRow[] = [];

    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rowNumber = i + 2; // 1-based CSV line number (row 1 is header)

        const companyName = getMappedValue(row, mapping, "name");
        const firstName = getMappedValue(row, mapping, "first_name");
        const lastName = getMappedValue(row, mapping, "last_name");
        const contactPerson = getMappedValue(row, mapping, "contact_person");

        const fullName = [firstName, lastName].filter(Boolean).join(" ").trim();
        const resolvedName = companyName || fullName || contactPerson;

        const street = getMappedValue(row, mapping, "address_line1");
        const houseNo = getMappedValue(row, mapping, "house_number");
        const addressLine1 = [street, houseNo].filter(Boolean).join(" ").trim();

        const vatId = getMappedValue(row, mapping, "vat_id") || undefined;
        const leitwegId = getMappedValue(row, mapping, "leitweg_id") || undefined;

        const resolvedContact =
            contactPerson || (companyName && fullName ? fullName : undefined);

        const clientType: MigrationClientType =
            !companyName && fullName && !vatId && !leitwegId
                ? "person"
                : "company";

        const validated = validateAndNormalizeMigrationClient(
            {
                name: resolvedName,
                contact_person: resolvedContact,
                client_type: clientType,
                address_line1: addressLine1,
                address_line2: getMappedValue(row, mapping, "address_line2") || undefined,
                postal_code: getMappedValue(row, mapping, "postal_code"),
                city: getMappedValue(row, mapping, "city"),
                country: getMappedValue(row, mapping, "country"),
                email: getMappedValue(row, mapping, "email") || undefined,
                phone: getMappedValue(row, mapping, "phone") || undefined,
                vat_id: vatId,
                tax_number: getMappedValue(row, mapping, "tax_number") || undefined,
                leitweg_id: leitwegId,
            },
            rowNumber,
        );

        if (validated.valid) {
            clients.push(validated.client);
        } else {
            invalidRows.push({
                rowNumber,
                reason: validated.reason,
            });
        }
    }

    return { clients, invalidRows };
}

/**
 * Convert a validated migration client into the exact Appwrite `clients` document
 * matching `appwrite.config.json` (including required `registrationDate` and `status`).
 */
export function toAppwriteClientDocument(
    client: NormalizedMigrationClient,
    userId: string,
    nowIso = new Date().toISOString(),
): Record<string, unknown> {
    return {
        userId,
        name: client.name,
        contactPerson: client.contact_person || null,
        clientType: normalizeClientType(client.client_type),
        addressLine1: client.address_line1 || "—",
        addressLine2: client.address_line2 || null,
        postalCode: client.postal_code || "00000",
        city: client.city || "Unbekannt",
        country: client.country || "Deutschland",
        email: client.email || null,
        phone: client.phone || null,
        vatId: client.vat_id || null,
        taxNumber: client.tax_number || null,
        leitwegId: client.leitweg_id || null,
        registrationDate: nowIso,
        status: "active",
    };
}
