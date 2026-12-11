/**
 * Prices of bookable services are stored net. Consumers must see the final
 * price including VAT (PAngV), and the draft invoice must use the same rate.
 */

export interface TaxProfile {
    isSmallBusiness?: boolean;
    isFlatRateFarming?: boolean;
}

/** VAT rate for a service: explicit service rate, else the product rate, else the seller default. */
export function serviceVatRate(
    company: TaxProfile,
    serviceRate?: number | null,
    productRate?: number | null,
): number {
    if (company.isSmallBusiness) return 0;
    if (typeof serviceRate === "number" && Number.isFinite(serviceRate)) return serviceRate;
    if (typeof productRate === "number" && Number.isFinite(productRate)) return productRate;
    return company.isFlatRateFarming ? 7.8 : 19;
}

/** Gross amount in cents, rounded to the cent as on the invoice. */
export function grossCents(netCents: number, vatRatePercent: number): number {
    return Math.round(netCents * (1 + vatRatePercent / 100));
}
