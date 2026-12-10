"use client";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/contexts/LanguageContext";
import type { PriceMode } from "@/lib/currencyUtils";

const STORAGE_KEY = "rechly.priceMode";

/** Last price mode the user picked for new documents (net by default). */
export function readPreferredPriceMode(): PriceMode {
    if (typeof window === "undefined") return "net";
    try {
        return window.localStorage.getItem(STORAGE_KEY) === "gross" ? "gross" : "net";
    } catch {
        return "net";
    }
}

function storePreferredPriceMode(mode: PriceMode) {
    try {
        window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
        // Private mode or storage disabled: the choice still applies to this document.
    }
}

/**
 * Net/gross switch for price entry on invoices and offers. Line prices in
 * form state stay net; the switch only changes what the user types and sees.
 */
export function PriceModeToggle({
    value,
    onChange,
}: {
    value: PriceMode;
    onChange: (mode: PriceMode) => void;
}) {
    const { t } = useLanguage();
    return (
        <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">{t("invoiceCreate.priceModeLabel")}</span>
                <Tabs
                    value={value}
                    onValueChange={(next) => {
                        const mode: PriceMode = next === "gross" ? "gross" : "net";
                        storePreferredPriceMode(mode);
                        onChange(mode);
                    }}
                >
                    <TabsList aria-label={t("invoiceCreate.priceModeLabel")}>
                        <TabsTrigger value="net">{t("invoiceCreate.priceModeNet")}</TabsTrigger>
                        <TabsTrigger value="gross">{t("invoiceCreate.priceModeGross")}</TabsTrigger>
                    </TabsList>
                </Tabs>
            </div>
            {value === "gross" && (
                <p className="text-xs text-muted-foreground">{t("invoiceCreate.priceModeHint")}</p>
            )}
        </div>
    );
}
