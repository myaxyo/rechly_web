/**
 * Durchschnittssatz for agricultural businesses under § 24 UStG
 * (7.8 % since 1 January 2025; forestry products carry 5.5 %).
 * The farmer charges this VAT on invoices but does not remit it —
 * it compensates their non-deductible input tax (Vorsteuerpauschale).
 */
export const FLAT_RATE_FARMING_VAT = 7.8;
export const FLAT_RATE_FORESTRY_VAT = 5.5;

/** Selectable VAT rates across invoice, offer, product and expense forms. */
export const VAT_RATE_OPTIONS: Array<{ value: number; label: string }> = [
    { value: 19, label: "19%" },
    { value: 7, label: "7%" },
    { value: FLAT_RATE_FARMING_VAT, label: "7,8% (§ 24 UStG)" },
    { value: FLAT_RATE_FORESTRY_VAT, label: "5,5% (§ 24 UStG)" },
    { value: 0, label: "0%" },
];

/** Rates the AI draft parser may keep; anything else falls back to the default. */
export const KNOWN_VAT_RATES = VAT_RATE_OPTIONS.map((option) => option.value);

/** True for the rates in the fixed list (19, 7, 7.8, 5.5, 0). */
export function isListedVatRate(rate: number): boolean {
    return KNOWN_VAT_RATES.includes(rate);
}

/**
 * "Anderer Satz …": a rate typed by the user, e.g. 20 for Austrian VAT.
 * Accepts 0–100 with up to two decimals, with a comma or a dot.
 * Returns null for anything else.
 */
export function parseCustomVatRate(input: string | number): number | null {
    const text = String(input).trim().replace(/\s*%$/, "").replace(",", ".");
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return null;
    const rate = Number(text);
    return rate >= 0 && rate <= 100 ? rate : null;
}

/** A stored rate must be a number from 0 to 100 with at most two decimals. */
export function isValidVatRate(value: unknown): boolean {
    return typeof value === "number" && Number.isFinite(value) && parseCustomVatRate(String(value)) !== null;
}

/** German error text for API routes when a line or product has an invalid rate. */
export const INVALID_VAT_RATE_MESSAGE =
    "Ungültiger Steuersatz: erlaubt sind 0 bis 100 % mit höchstens zwei Nachkommastellen.";

/** Label for a rate, German style: 20 → "20%", 20.5 → "20,5%". */
export function formatVatRateLabel(rate: number): string {
    return `${rate.toLocaleString("de-DE", { maximumFractionDigits: 2 })}%`;
}

/**
 * Rate for a line from the AI parser. Listed rates are kept. Any other
 * valid rate is kept only when the user wrote it ("20 %", "20,5%"), so
 * the model cannot invent one.
 */
export function aiVatRate(candidate: unknown, promptText: string, fallback: number): number {
    const rate = Number(candidate);
    if (isListedVatRate(rate)) return rate;
    if (parseCustomVatRate(String(candidate)) === null) return fallback;
    const written = promptText.replace(/,/g, ".");
    const pattern = new RegExp(`(^|[^\\d.])${String(rate).replace(".", "\\.")}\\s*(%|prozent)`, "i");
    return pattern.test(written) ? rate : fallback;
}

/** A default for new lines only; never rewrite saved documents or user edits. */
export function defaultVatRate(
    smallBusiness: boolean | undefined,
    productRate?: number | null,
    flatRateFarming?: boolean,
): number {
    if (smallBusiness) return 0;
    // An explicit product rate wins (e.g. the 19 % drinks exception under § 24);
    // the regime default only applies to fresh, product-less lines.
    return productRate ?? (flatRateFarming ? FLAT_RATE_FARMING_VAT : 19);
}
