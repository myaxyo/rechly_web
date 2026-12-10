"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup,
    DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Appearance = "light" | "dark" | "system";
let memoryAppearance: Appearance = "light";
function getAppearance(): Appearance {
    try {
        const saved = localStorage.getItem("rechly.dashboard.appearance");
        if (saved === "light" || saved === "dark" || saved === "system") return saved;
    } catch {}
    return memoryAppearance;
}
function subscribeAppearance(notify: () => void) {
    window.addEventListener("storage", notify);
    window.addEventListener("rechly-appearance", notify);
    return () => {
        window.removeEventListener("storage", notify);
        window.removeEventListener("rechly-appearance", notify);
    };
}
function subscribeSystem(notify: () => void) {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    query.addEventListener("change", notify);
    return () => query.removeEventListener("change", notify);
}
const AppearanceContext = createContext<{
    appearance: Appearance;
    change: (value: Appearance) => void;
}>({ appearance: "light", change: () => {} });

export default function DashboardAppearance({ children }: { children: React.ReactNode }) {
    const appearance = useSyncExternalStore(subscribeAppearance, getAppearance, () => "light" as Appearance);
    const systemDark = useSyncExternalStore(subscribeSystem, () => window.matchMedia("(prefers-color-scheme: dark)").matches, () => false);
    const dark = appearance === "dark" || (appearance === "system" && systemDark);
    const change = (value: Appearance) => {
        memoryAppearance = value;
        try { localStorage.setItem("rechly.dashboard.appearance", value); } catch {}
        window.dispatchEvent(new Event("rechly-appearance"));
    };
    // Keep <html class="dark"> in sync so Radix portals (Dialog, Select,
    // Popover, Sheet, toasts) pick up .dark tokens outside this wrapper.
    useEffect(() => {
        const root = document.documentElement;
        root.classList.toggle("dark", dark);
        root.style.colorScheme = dark ? "dark" : "light";
        return () => {
            root.classList.remove("dark");
            root.style.colorScheme = "";
        };
    }, [dark]);
    return (
        <AppearanceContext.Provider value={{ appearance, change }}>
            <div className={`dashboard-appearance${dark ? " dark" : ""}`} data-appearance={dark ? "dark" : "light"}
                style={{ minHeight: "100vh", colorScheme: dark ? "dark" : "light" }}>
                {children}
            </div>
        </AppearanceContext.Provider>
    );
}

/** Appearance (light/dark/system) switcher for the dashboard header: an icon button so it never crowds out the page title. */
export function AppearanceSelect() {
    const { appearance, change } = useContext(AppearanceContext);
    const { t } = useLanguage();
    const Icon = appearance === "dark" ? Moon : appearance === "system" ? Monitor : Sun;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon" aria-label={`${t("appearance.label")}: ${t(`appearance.${appearance}`)}`} title={t("appearance.label")}>
                    <Icon />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuLabel>{t("appearance.label")}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={appearance} onValueChange={(v) => change(v as Appearance)}>
                    <DropdownMenuRadioItem value="light"><Sun />{t("appearance.light")}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="dark"><Moon />{t("appearance.dark")}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="system"><Monitor />{t("appearance.system")}</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
