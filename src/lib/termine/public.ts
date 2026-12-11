import { Query, type Databases } from "node-appwrite";
import { createAdminClient, DATABASE_ID } from "@/lib/appwrite-server";
import { isTermineEnabled } from "@/lib/features";
import { T, TermineError, isUnprovisioned } from "@/lib/termine/store";
import type { SettingsRow } from "@/lib/termine/booking";
import { loadCompanyDefaults, type CompanyBookingDefaults, type CompanyLegalInfo } from "./settings-defaults";
import { grossCents, serviceVatRate } from "./pricing";
import { recordId } from "./store";

export interface PublicBusiness {
    slug: string;
    displayName: string;
    description?: string;
    timezone: string;
    language: string;
    slotIntervalMinutes: number;
    minNoticeMinutes: number;
    maxHorizonDays: number;
    cancelNoticeMinutes: number;
    rescheduleNoticeMinutes: number;
    confirmationMode: string;
    allowAnyStaff: boolean;
    showPrices: boolean;
    currency: string;
    contactEmail?: string;
    contactPhone?: string;
    address?: string;
    website?: string;
    /** Prices are shown including VAT (false for § 19 UStG small businesses). */
    pricesIncludeVat: boolean;
    legal?: CompanyLegalInfo;
}

/** Resolve a published, enabled business by slug, enriched with core Company Info defaults. Throws 404 otherwise. */
export async function resolvePublicBusiness(
    slug: string,
): Promise<{ db: Databases; settings: SettingsRow; companyDefaults: CompanyBookingDefaults }> {
    if (!isTermineEnabled()) {
        throw new TermineError("Diese Buchungsseite existiert nicht.", 404);
    }
    const { databases } = await createAdminClient();
    let found;
    try {
        found = await databases.listDocuments(DATABASE_ID, T.SETTINGS, [
            Query.equal("slug", slug),
            Query.limit(2),
        ]);
    } catch (error) {
        if (isUnprovisioned(error)) {
            throw new TermineError("Diese Buchungsseite existiert nicht.", 404);
        }
        throw error;
    }
    const settings = (found.documents as unknown as SettingsRow[]).find((s) => s.enabled && s.published);
    if (!settings) throw new TermineError("Diese Buchungsseite existiert nicht.", 404);
    const companyDefaults = await loadCompanyDefaults(databases, String(settings.userId));
    return { db: databases, settings, companyDefaults };
}

export function toPublicBusiness(
    s: SettingsRow,
    companyDefaults: CompanyBookingDefaults = {},
): PublicBusiness {
    const ext = s as unknown as {
        description?: string;
        contactEmail?: string;
        contactPhone?: string;
        address?: string;
        website?: string;
    };
    return {
        slug: s.slug,
        displayName: s.displayName || companyDefaults.displayName || s.slug,
        description: ext.description,
        timezone: s.timezone,
        language: s.language,
        slotIntervalMinutes: s.slotIntervalMinutes,
        minNoticeMinutes: s.minNoticeMinutes,
        maxHorizonDays: s.maxHorizonDays,
        cancelNoticeMinutes: s.cancelNoticeMinutes,
        rescheduleNoticeMinutes: s.rescheduleNoticeMinutes,
        confirmationMode: s.confirmationMode,
        allowAnyStaff: s.allowAnyStaff,
        showPrices: s.showPrices,
        currency: s.currency,
        contactEmail: ext.contactEmail || companyDefaults.contactEmail,
        contactPhone: ext.contactPhone || companyDefaults.contactPhone,
        address: ext.address || companyDefaults.address,
        website: ext.website || companyDefaults.website,
        pricesIncludeVat: !companyDefaults.isSmallBusiness,
        legal: companyDefaults.legal,
    };
}

export interface PublicServiceItem {
    id: string;
    name: string;
    description?: string;
    category?: string;
    durationMinutes: number;
    /** Final price for the customer (gross), only when prices are shown. */
    priceCents?: number;
    currency: string;
    staffIds: string[];
}

export interface PublicStaffItem {
    id: string;
    name: string;
    description?: string;
    color?: string;
    serviceIds: string[];
}

/** Bookable services (with consumer prices) and staff of a published business. */
export async function loadPublicCatalog(
    db: Databases,
    settings: SettingsRow,
    companyDefaults: CompanyBookingDefaults,
): Promise<{ services: PublicServiceItem[]; staff: PublicStaffItem[] }> {
    const [services, staff] = await Promise.all([
        db.listDocuments(DATABASE_ID, T.SERVICES, [
            Query.equal("userId", settings.userId),
            Query.equal("active", true),
            Query.equal("publicVisible", true),
            Query.orderAsc("sortOrder"),
            Query.limit(100),
        ]),
        db.listDocuments(DATABASE_ID, T.STAFF, [
            Query.equal("userId", settings.userId),
            Query.equal("active", true),
            Query.equal("bookable", true),
            Query.limit(100),
        ]),
    ]);
    const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
    const serviceItems = services.documents.map((doc) => {
        const r = doc as unknown as Record<string, unknown>;
        const net = Number(r.priceCents ?? 0);
        const rate = serviceVatRate(companyDefaults, typeof r.taxRatePercent === "number" ? r.taxRatePercent : null);
        return {
            id: String(r.$id),
            name: String(r.name ?? ""),
            description: str(r.description),
            category: str(r.category),
            durationMinutes: Number(r.durationMinutes ?? 30),
            priceCents: settings.showPrices ? grossCents(net, rate) : undefined,
            currency: String(r.currency ?? "EUR"),
            staffIds: Array.isArray(r.staffIds) ? (r.staffIds as string[]) : [],
        };
    });
    const staffDocs: Array<Record<string, unknown>> =
        staff.documents.length > 0
            ? (staff.documents as unknown as Array<Record<string, unknown>>)
            : [{ $id: recordId(String(settings.userId), "staff:owner"), name: settings.displayName || "Inhaber", serviceIds: [] }];
    const staffItems = staffDocs.map((r) => ({
        id: String(r.$id),
        name: String(r.name ?? ""),
        description: str(r.description),
        color: str(r.color),
        serviceIds: Array.isArray(r.serviceIds) ? (r.serviceIds as string[]) : [],
    }));
    return { services: serviceItems, staff: staffItems };
}
