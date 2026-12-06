import { ID, Permission, Role, type Databases } from "node-appwrite";
import { COLLECTIONS, DATABASE_ID } from "@/lib/appwrite-server";
import { writeClientWithMetadata } from "@/lib/server/clientMetadata";
import { eInvoiceWrite } from "@/lib/eRechnung/identifiers";
import { createInvoiceRecord } from "@/lib/server/invoiceWrite";
import { roundCurrency } from "@/lib/currencyUtils";

/**
 * Write-side MCP tool operations. Each mirrors the corresponding HTTP
 * route's document shape and owner permissions, adds the validation the
 * model needs (precise field errors instead of Appwrite 400s), and stamps
 * every document with the token's userId — never a client-supplied one.
 */

export class McpWriteError extends Error {}

const ownerPermissions = (userId: string) => [
    Permission.read(Role.user(userId)),
    Permission.update(Role.user(userId)),
    Permission.delete(Role.user(userId)),
];

const required = (value: string | undefined, field: string, max: number): string => {
    const text = (value ?? "").trim();
    if (!text) throw new McpWriteError(`${field} is required.`);
    if (text.length > max) throw new McpWriteError(`${field} must be at most ${max} characters.`);
    return text;
};

const optional = (value: string | undefined, field: string, max: number): string | null => {
    const text = (value ?? "").trim();
    if (!text) return null;
    if (text.length > max) throw new McpWriteError(`${field} must be at most ${max} characters.`);
    return text;
};

const amount = (value: number, field: string): number => {
    if (!Number.isFinite(value) || value < 0 || value > 1_000_000_000) {
        throw new McpWriteError(`${field} must be a number between 0 and 1000000000.`);
    }
    return value;
};

const taxRate = (value: number, field = "tax_rate_percent"): number => {
    if (!Number.isFinite(value) || value < 0 || value > 100) {
        throw new McpWriteError(`${field} must be between 0 and 100.`);
    }
    return value;
};

export interface CreateClientInput {
    name: string;
    address_line1: string;
    postal_code: string;
    city: string;
    contact_person?: string;
    address_line2?: string;
    country?: string;
    email?: string;
    phone?: string;
    vat_id?: string;
}

export async function createClientRecord(db: Databases, userId: string, input: CreateClientInput) {
    const email = optional(input.email, "email", 128);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new McpWriteError("email must be a valid email address.");
    }
    const documentData: Record<string, unknown> = {
        userId,
        ...eInvoiceWrite(undefined),
        clientType: "company",
        name: required(input.name, "name", 128),
        contactPerson: optional(input.contact_person, "contact_person", 128),
        addressLine1: required(input.address_line1, "address_line1", 255),
        addressLine2: optional(input.address_line2, "address_line2", 255),
        postalCode: required(input.postal_code, "postal_code", 32),
        city: required(input.city, "city", 128),
        country: optional(input.country, "country", 128) || "Deutschland",
        email,
        phone: optional(input.phone, "phone", 48),
        vatId: optional(input.vat_id, "vat_id", 32),
        taxNumber: null,
        leitwegId: null,
        registrationDate: new Date().toISOString(),
        status: "active",
    };
    const documentId = ID.unique();
    const doc = await writeClientWithMetadata(db, documentData, (data) =>
        db.createDocument(DATABASE_ID, COLLECTIONS.CLIENTS, documentId, data, ownerPermissions(userId)),
    );
    return { id: doc.$id, name: String(doc.name ?? documentData.name) };
}

export interface CreateProductInput {
    name: string;
    price: number;
    tax_rate_percent: number;
    description?: string;
    unit_of_measure?: string;
}

export async function createProductRecord(db: Databases, userId: string, input: CreateProductInput) {
    const doc = await db.createDocument(
        DATABASE_ID,
        COLLECTIONS.PRODUCTS,
        ID.unique(),
        {
            userId,
            name: required(input.name, "name", 255),
            description: optional(input.description, "description", 1000),
            price: amount(input.price, "price"),
            taxRatePercent: taxRate(input.tax_rate_percent),
            unitOfMeasure: optional(input.unit_of_measure, "unit_of_measure", 32) || "Stück",
        },
        ownerPermissions(userId),
    );
    return { id: doc.$id, name: String(doc.name ?? input.name), price: doc.price };
}

export interface CreateInvoiceInput {
    client_id: string;
    items: Array<{
        description: string;
        quantity: number;
        price: number;
        tax_rate_percent: number;
        unit_of_measure?: string;
        discount_percent?: number;
        product_id?: string;
    }>;
    issue_date?: string;
    due_date?: string;
    notes?: string;
    payment_terms?: string;
}

/**
 * Creates a DRAFT invoice through the same code path as the web UI
 * (number allocated sequentially, identifier snapshot taken). The user
 * reviews and finalizes it in Rechly or via set_invoice_status.
 */
export async function createInvoiceDraft(db: Databases, userId: string, input: CreateInvoiceInput) {
    required(input.client_id, "client_id", 64);
    if (!Array.isArray(input.items) || input.items.length === 0) {
        throw new McpWriteError("items must contain at least one line item.");
    }
    if (input.items.length > 100) throw new McpWriteError("items must contain at most 100 line items.");
    for (const [index, item] of input.items.entries()) {
        required(item.description, `items[${index}].description`, 1000);
        if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 1_000_000) {
            throw new McpWriteError(`items[${index}].quantity must be greater than 0.`);
        }
        amount(item.price, `items[${index}].price`);
        taxRate(item.tax_rate_percent, `items[${index}].tax_rate_percent`);
        if (item.discount_percent !== undefined && (!Number.isFinite(item.discount_percent) || item.discount_percent < 0 || item.discount_percent > 100)) {
            throw new McpWriteError(`items[${index}].discount_percent must be between 0 and 100.`);
        }
    }
    const created = await createInvoiceRecord(db, userId, {
        client_id: input.client_id,
        items: input.items,
        ...(input.issue_date ? { issue_date: input.issue_date } : {}),
        ...(input.due_date ? { due_date: input.due_date } : {}),
        ...(input.notes ? { notes: input.notes } : {}),
        ...(input.payment_terms ? { payment_terms: input.payment_terms } : {}),
    });
    return { ...created, status: "draft" as const };
}

export type InvoiceStatus = "draft" | "sent" | "paid" | "cancelled";

const ALLOWED_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
    draft: ["sent", "paid", "cancelled"],
    sent: ["paid", "cancelled"],
    paid: [],
    cancelled: [],
};

export interface StatusPreview {
    invoiceId: string;
    invoiceNumber: string | null;
    currentStatus: InvoiceStatus;
    requestedStatus: InvoiceStatus;
    totalGross: number;
}

async function loadOwnedInvoice(db: Databases, userId: string, invoiceId: string) {
    let doc;
    try {
        doc = await db.getDocument(DATABASE_ID, COLLECTIONS.INVOICES, invoiceId);
    } catch {
        throw new McpWriteError("Invoice not found.");
    }
    if (doc.userId !== userId) throw new McpWriteError("Invoice not found.");
    return doc;
}

/** Preview (confirm=false) or apply (confirm=true) an invoice status change. */
export async function setInvoiceStatus(
    db: Databases,
    userId: string,
    invoiceId: string,
    requested: InvoiceStatus,
    confirm: boolean,
): Promise<StatusPreview & { applied: boolean }> {
    const doc = await loadOwnedInvoice(db, userId, invoiceId);
    const current = (typeof doc.status === "string" && doc.status in ALLOWED_TRANSITIONS
        ? doc.status
        : "draft") as InvoiceStatus;
    if (current === requested) {
        throw new McpWriteError(`Invoice is already ${requested}.`);
    }
    if (!ALLOWED_TRANSITIONS[current].includes(requested)) {
        throw new McpWriteError(
            `Cannot change a ${current} invoice to ${requested}. Paid and cancelled invoices are final.`,
        );
    }
    const preview: StatusPreview = {
        invoiceId,
        invoiceNumber: typeof doc.invoiceNumber === "string" ? doc.invoiceNumber : null,
        currentStatus: current,
        requestedStatus: requested,
        totalGross: roundCurrency(Number(doc.totalGross ?? 0)),
    };
    if (!confirm) return { ...preview, applied: false };
    await db.updateDocument(DATABASE_ID, COLLECTIONS.INVOICES, invoiceId, { status: requested });
    return { ...preview, applied: true };
}

export interface CreateExpenseInput {
    vendor_name: string;
    amount_gross: number;
    date?: string;
    description?: string;
    vat_rate_percent?: number;
    category?: string;
}

export async function createExpenseRecord(db: Databases, userId: string, input: CreateExpenseInput) {
    const gross = amount(input.amount_gross, "amount_gross");
    const vatRatePercent = taxRate(input.vat_rate_percent ?? 19, "vat_rate_percent");
    const amountNet = roundCurrency(gross / (1 + vatRatePercent / 100));
    const date = input.date?.trim() || new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
        throw new McpWriteError("date must be an ISO date (YYYY-MM-DD).");
    }
    const doc = await db.createDocument(
        DATABASE_ID,
        COLLECTIONS.EXPENSES,
        ID.unique(),
        {
            userId,
            date,
            vendorName: required(input.vendor_name, "vendor_name", 200),
            description: optional(input.description, "description", 1000),
            amountNet,
            vatAmount: roundCurrency(gross - amountNet),
            amountGross: gross,
            vatRatePercent,
            category: optional(input.category, "category", 50) || "other",
            paymentMethod: "bank_transfer",
            status: "pending",
        },
        ownerPermissions(userId),
    );
    return { id: doc.$id, vendor: input.vendor_name, amount_gross: gross, date };
}
