import type { DeliveryLocation, EInvoiceData, PartyIdentifier } from "./identifiers";

/** Format a party identifier for human-readable PDF output without technical scheme/BT codes. */
export function formatPartyIdentifier(
    id?: PartyIdentifier,
    fallbackLabel = "ID",
): string {
    if (!id?.value) return "";
    if (id.scheme === "0088") return `GLN: ${id.value}`;
    return `${fallbackLabel}: ${id.value}`;
}

/** Format a delivery location for human-readable PDF output with plain GLN when present. */
export function formatDeliveryLocation(delivery?: DeliveryLocation): string {
    if (!delivery) return "";
    const cityLine = [delivery.postal_code, delivery.city].filter(Boolean).join(" ");
    const addressParts = [
        delivery.name,
        delivery.street,
        cityLine,
        delivery.country && delivery.country !== "DE" ? delivery.country : "",
    ].filter(Boolean);
    const idText = delivery.identifier
        ? ` (${formatPartyIdentifier(delivery.identifier, "ID")})`
        : "";
    return `Lieferort: ${addressParts.join(", ")}${idText}`;
}

/** Shared human-readable snapshot for PDF previews (plain GLN, no 0088 or BT-xx prefixes). */
export function identifierSummary(data?: EInvoiceData): string {
    if (!data) return "";
    const lines: string[] = [];
    if (data.buyer_identifier) {
        lines.push(formatPartyIdentifier(data.buyer_identifier, "Kunden-ID"));
    }
    if (data.seller_identifier) {
        lines.push(formatPartyIdentifier(data.seller_identifier, "Verkäufer-ID"));
    }
    if (data.delivery) {
        lines.push(formatDeliveryLocation(data.delivery));
    }
    return lines.filter(Boolean).join("\n");
}
