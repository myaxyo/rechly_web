import { isoDayOrNull } from "@/lib/invoiceStatus";
import type { ServiceDates } from "./servicePeriod";

/**
 * Dates of an invoice between the stored document and the import/backup format.
 *
 * Stored: `deliveryDate` is the last day of the service, `deliveryDateStart`/`deliveryDateEnd`
 * the period. Backup (shared with Rechly Desktop): `delivery_date` is the first day or the
 * only one, `delivery_date_until` the last day of a period.
 */

function periodForBackup(start: unknown, end: unknown, single?: unknown): ServiceDates {
    const [from, until] = [isoDayOrNull(start), isoDayOrNull(end)];
    if (from && until && until > from) return { delivery_date: from, delivery_date_until: until };
    const date = until ?? from ?? isoDayOrNull(single);
    return date ? { delivery_date: date } : {};
}

export function invoiceDatesForBackup(doc: Record<string, unknown>): ServiceDates & { paid_at?: string } {
    const paidAt = doc.status === "paid" ? isoDayOrNull(doc.paidAt) : null;
    return {
        ...periodForBackup(doc.deliveryDateStart, doc.deliveryDateEnd, doc.deliveryDate),
        ...(paidAt ? { paid_at: paidAt } : {}),
    };
}

export function itemDatesForBackup(doc: Record<string, unknown>): ServiceDates {
    return periodForBackup(doc.serviceDateStart, doc.serviceDateEnd);
}

const germanDate = (iso: string) => iso.split("-").reverse().join(".");

/** Days of an imported period; throws a message for the user when a date cannot be read. */
function readPeriod(dates: ServiceDates): { start: string; end: string } | null {
    if (!dates.delivery_date) return null;
    const start = isoDayOrNull(dates.delivery_date);
    if (!start) throw new Error(`Leistungsdatum „${dates.delivery_date}“ ist kein gültiges Datum.`);
    if (!dates.delivery_date_until) return { start, end: start };
    const end = isoDayOrNull(dates.delivery_date_until);
    if (!end) throw new Error(`Leistungszeitraum bis „${dates.delivery_date_until}“ ist kein gültiges Datum.`);
    if (end < start) throw new Error(`Leistungszeitraum: Das Ende (${germanDate(end)}) liegt vor dem Beginn (${germanDate(start)}).`);
    return { start, end };
}

/** `optional` holds attributes that an older installation may not have yet. */
export function invoiceDatesForImport(
    invoice: ServiceDates & { issue_date: string; status?: string; paid_at?: string },
): { deliveryDate: string; optional: Record<string, string> } {
    const period = readPeriod(invoice);
    const paidAt = invoice.status === "paid" ? isoDayOrNull(invoice.paid_at) : null;
    return {
        deliveryDate: period?.end ?? invoice.issue_date,
        optional: {
            ...(period && period.end !== period.start ? { deliveryDateStart: period.start, deliveryDateEnd: period.end } : {}),
            ...(paidAt ? { paidAt } : {}),
        },
    };
}

export function itemDatesForImport(item: ServiceDates): Record<string, string> {
    const period = readPeriod(item);
    return period ? { serviceDateStart: period.start, serviceDateEnd: period.end } : {};
}
