import type { Databases } from "node-appwrite";
import { writeInvoiceStatus } from "@/lib/server/invoiceStatusWrite";

/**
 * Marks an invoice paid because a bank line was assigned to it, on the day the bank
 * booked the money. An invoice that is already paid keeps its recorded payment day and
 * Skonto: the line only joins it, so taking the line back does not reopen the invoice.
 */
export async function markPaidByBankLine(
    databases: Pick<Databases, "updateDocument">,
    invoice: { $id: string; status?: unknown; paidAt?: unknown } & Record<string, unknown>,
    bookedOn: string | null,
    withSkonto: boolean | undefined,
): Promise<void> {
    if (invoice.status === "paid") return;
    if ((await writeInvoiceStatus(databases, invoice, "paid", bookedOn, withSkonto)) === undefined) {
        // a booking day the paid date does not accept (in the future): today
        await writeInvoiceStatus(databases, { ...invoice, paidAt: null }, "paid", undefined, withSkonto);
    }
}
