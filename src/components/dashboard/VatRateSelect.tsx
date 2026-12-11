"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
    Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatVatRateLabel, parseCustomVatRate, VAT_RATE_OPTIONS } from "@/lib/vatDefaults";

const CUSTOM = "custom";

interface VatRateSelectProps {
    value: number;
    onChange: (rate: number) => void;
    /** Defaults to the shared list; products pass their own labels. */
    options?: Array<{ value: number; label: string }>;
    id?: string;
    ariaLabel?: string;
    triggerClassName?: string;
}

/**
 * VAT rate picker: the fixed German rates plus "Anderer Satz …" for any
 * rate from 0 to 100 % (e.g. foreign VAT). A saved rate that is not in
 * the list shows as its own entry, so editing never changes it.
 */
export function VatRateSelect({ value, onChange, options = VAT_RATE_OPTIONS, id, ariaLabel, triggerClassName }: VatRateSelectProps) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState("");
    const [touched, setTouched] = useState(false);

    const listed = options.some((option) => option.value === value);
    const parsed = parseCustomVatRate(draft);

    const openDialog = () => {
        setDraft(listed ? "" : String(value).replace(".", ","));
        setTouched(false);
        setOpen(true);
    };

    const apply = () => {
        setTouched(true);
        if (parsed === null) return;
        onChange(parsed);
        setOpen(false);
    };

    return (
        <>
            <Select
                value={String(value)}
                onValueChange={(next) => {
                    if (next === CUSTOM) openDialog();
                    else onChange(Number(next));
                }}
            >
                <SelectTrigger id={id} aria-label={ariaLabel} className={triggerClassName}>
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {options.map((option) => (
                        <SelectItem key={String(option.value)} value={String(option.value)}>{option.label}</SelectItem>
                    ))}
                    {!listed && <SelectItem value={String(value)}>{formatVatRateLabel(value)}</SelectItem>}
                    <SelectSeparator />
                    <SelectItem value={CUSTOM}>{t("vat.customOption")}</SelectItem>
                </SelectContent>
            </Select>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-sm">
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            // React events bubble through portals: without this the
                            // form around the select (e.g. the product form) submits too.
                            event.stopPropagation();
                            apply();
                        }}
                    >
                        <DialogHeader>
                            <DialogTitle>{t("vat.customTitle")}</DialogTitle>
                            <DialogDescription>{t("vat.customDescription")}</DialogDescription>
                        </DialogHeader>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="custom-vat-rate">{t("vat.customLabel")}</Label>
                            <div className="flex items-center gap-2">
                                <Input
                                    id="custom-vat-rate"
                                    inputMode="decimal"
                                    autoFocus
                                    placeholder="20"
                                    value={draft}
                                    aria-invalid={touched && parsed === null}
                                    aria-describedby="custom-vat-rate-hint"
                                    onChange={(event) => setDraft(event.target.value)}
                                    onBlur={() => setTouched(true)}
                                />
                                <span className="text-sm text-muted-foreground">%</span>
                            </div>
                            {touched && parsed === null && (
                                <p className="text-sm text-destructive">{t("vat.customInvalid")}</p>
                            )}
                            <p id="custom-vat-rate-hint" className="text-xs text-muted-foreground">{t("vat.customForeignHint")}</p>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("vat.customCancel")}</Button>
                            <Button type="submit">{t("vat.customApply")}</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
