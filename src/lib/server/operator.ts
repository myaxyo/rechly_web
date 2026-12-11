/**
 * Operator details for the Impressum (§ 18 Abs. 1 MStV) and the privacy
 * policy (Art. 13 DSGVO). Read from server environment variables at
 * request time, so every instance shows its own operator and no personal
 * address lives in the source code:
 *
 *   RECHLY_OPERATOR_NAME="Erika Mustermann"
 *   RECHLY_OPERATOR_ADDRESS="Musterstraße 1, 12345 Musterstadt"
 *
 * Address lines are separated by commas. Unset → no operator block.
 */
export interface Operator {
    name: string;
    addressLines: string[];
}

export function getOperator(env: Record<string, string | undefined> = process.env): Operator | null {
    const name = env.RECHLY_OPERATOR_NAME?.trim();
    const addressLines = (env.RECHLY_OPERATOR_ADDRESS ?? "")
        .split(",")
        .map((line) => line.trim())
        .filter(Boolean);
    if (!name || addressLines.length === 0) return null;
    return { name, addressLines };
}
