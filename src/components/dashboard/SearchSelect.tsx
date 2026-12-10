"use client";

import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface SearchSelectOption {
    value: string;
    label: string;
    /** Second line, e.g. contact person and city. */
    description?: string;
    /** Right-aligned text, e.g. a price. */
    meta?: string;
    /** Extra text that should match the search but is not displayed. */
    keywords?: string;
}

interface SearchSelectProps {
    options: SearchSelectOption[];
    /** Selected value. Leave undefined for a picker that only triggers an action. */
    value?: string;
    onSelect: (value: string) => void;
    placeholder: string;
    searchPlaceholder: string;
    emptyText: string;
    ariaLabel?: string;
    invalid?: boolean;
    className?: string;
    id?: string;
}

/** A select with a search field, for lists that outgrow a plain dropdown. */
export default function SearchSelect({
    options,
    value,
    onSelect,
    placeholder,
    searchPlaceholder,
    emptyText,
    ariaLabel,
    invalid,
    className,
    id,
}: SearchSelectProps) {
    const [open, setOpen] = useState(false);
    const selected = value ? options.find((option) => option.value === value) : undefined;

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    id={id}
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    aria-label={ariaLabel ?? placeholder}
                    aria-invalid={invalid || undefined}
                    className={cn(
                        "h-10 w-full justify-between gap-2 px-3 font-normal",
                        !selected && "text-muted-foreground",
                        className,
                    )}
                >
                    <span className="min-w-0 truncate">{selected ? selected.label : placeholder}</span>
                    <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
                <Command
                    filter={(itemValue, search, keywords) => {
                        const haystack = `${itemValue} ${(keywords ?? []).join(" ")}`.toLowerCase();
                        return search
                            .toLowerCase()
                            .split(/\s+/)
                            .filter(Boolean)
                            .every((term) => haystack.includes(term))
                            ? 1
                            : 0;
                    }}
                >
                    <CommandInput placeholder={searchPlaceholder} />
                    <CommandList>
                        <CommandEmpty>{emptyText}</CommandEmpty>
                        <CommandGroup>
                            {options.map((option) => (
                                <CommandItem
                                    key={option.value}
                                    value={`${option.label} ${option.value}`}
                                    keywords={[option.description ?? "", option.meta ?? "", option.keywords ?? ""]}
                                    onSelect={() => {
                                        onSelect(option.value);
                                        setOpen(false);
                                    }}
                                >
                                    <span className="flex min-w-0 flex-1 flex-col">
                                        <span className="truncate">{option.label}</span>
                                        {option.description && (
                                            <span className="truncate text-xs text-muted-foreground">{option.description}</span>
                                        )}
                                    </span>
                                    {option.meta && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{option.meta}</span>}
                                    {value !== undefined && (
                                        <Check className={cn("size-4", option.value === value ? "opacity-100" : "opacity-0")} />
                                    )}
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
