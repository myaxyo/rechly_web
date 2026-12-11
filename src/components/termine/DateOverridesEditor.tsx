"use client";

import { useMemo, useState } from "react";
import type { Dayjs } from "dayjs";
import { CalendarOff, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/contexts/LanguageContext";
import { del, post } from "@/lib/termine/client";
import {
    GERMAN_STATES,
    formatRanges,
    holidayName,
    rangesFromRow,
    upcomingHolidays,
    validateDay,
    type GermanState,
    type HoursRowLike,
    type TimeRange,
} from "@/lib/termine/hoursEditor";

const STATE_KEY = "rechly.termine.holidayState";

function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Closed days and special opening hours, including German public holidays. */
export default function DateOverridesEditor({ rows, onSaved }: { rows: HoursRowLike[]; onSaved: () => void | Promise<void> }) {
    const { language } = useLanguage();
    const de = language === "de";
    const l = (german: string, english: string) => (de ? german : english);
    const locale = de ? "de-DE" : "en-GB";

    const [date, setDate] = useState<Dayjs | null>(null);
    const [open, setOpen] = useState(false);
    const [periods, setPeriods] = useState<TimeRange[]>([{ start: "10:00", end: "14:00" }]);
    const [saving, setSaving] = useState(false);
    const [state, setState] = useState<GermanState | "">(() => {
        if (typeof window === "undefined") return "";
        const saved = window.localStorage.getItem(STATE_KEY);
        return saved && saved in GERMAN_STATES ? (saved as GermanState) : "";
    });
    const [importing, setImporting] = useState(false);
    const [showPast, setShowPast] = useState(false);

    const today = todayIso();
    const overrides = useMemo(
        () =>
            rows
                .filter((r): r is HoursRowLike & { date: string } => r.kind === "override" && !!r.date)
                .sort((a, b) => a.date.localeCompare(b.date)),
        [rows],
    );
    const upcoming = overrides.filter((r) => r.date >= today);
    const past = overrides.filter((r) => r.date < today);
    const visible = showPast ? overrides : upcoming;

    const fmtDate = (iso: string) =>
        new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

    async function saveOverride() {
        if (!date) {
            toast.warning(l("Bitte ein Datum wählen.", "Please choose a date."));
            return;
        }
        if (open && validateDay({ open: true, periods, breaks: [] })) {
            toast.error(l("Bitte gültige Öffnungszeiten eintragen.", "Please enter valid opening hours."));
            return;
        }
        setSaving(true);
        try {
            await post("/api/termine/hours", {
                kind: "override",
                date: date.format("YYYY-MM-DD"),
                closed: !open,
                periods: open ? periods : [],
                breaks: [],
            });
            toast.success(l("Ausnahme gespeichert.", "Date override saved."));
            setDate(null);
            await onSaved();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : l("Speichern fehlgeschlagen.", "Save failed."));
        } finally {
            setSaving(false);
        }
    }

    async function remove(iso: string) {
        try {
            await del(`/api/termine/hours?date=${iso}`);
            toast.success(l("Ausnahme entfernt.", "Override removed."));
            await onSaved();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : l("Löschen fehlgeschlagen.", "Delete failed."));
        }
    }

    async function importHolidays() {
        if (!state) return;
        window.localStorage.setItem(STATE_KEY, state);
        const existing = new Set(overrides.map((r) => r.date));
        const missing = upcomingHolidays(today, 366, state).filter((h) => !existing.has(h.date));
        if (missing.length === 0) {
            toast.info(l("Alle Feiertage der nächsten 12 Monate sind bereits eingetragen.", "All holidays of the next 12 months are already set."));
            return;
        }
        setImporting(true);
        try {
            for (const h of missing) {
                await post("/api/termine/hours", { kind: "override", date: h.date, closed: true, periods: [], breaks: [] });
            }
            toast.success(
                l(`${missing.length} Feiertage als geschlossen eingetragen.`, `${missing.length} holidays marked as closed.`),
            );
            await onSaved();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : l("Speichern fehlgeschlagen.", "Save failed."));
        } finally {
            setImporting(false);
        }
    }

    return (
        <Card className="dashboard-panel mt-[18px]">
            <CardHeader>
                <CardTitle>{l("Feiertage & Ausnahmen", "Holidays & exceptions")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
                <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
                    <p className="text-sm font-medium">{l("Gesetzliche Feiertage", "Public holidays")}</p>
                    <div className="flex flex-wrap items-center gap-2">
                        <Select value={state} onValueChange={(v) => setState(v as GermanState)}>
                            <SelectTrigger className="w-56" aria-label={l("Bundesland", "German state")}>
                                <SelectValue placeholder={l("Bundesland wählen", "Choose state")} />
                            </SelectTrigger>
                            <SelectContent>
                                {(Object.entries(GERMAN_STATES) as Array<[GermanState, string]>).map(([code, name]) => (
                                    <SelectItem key={code} value={code}>{name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Button type="button" variant="outline" disabled={!state || importing} onClick={() => void importHolidays()}>
                            {importing ? <Loader2 className="animate-spin" /> : <CalendarOff />}
                            {l("Feiertage der nächsten 12 Monate schließen", "Close on holidays for the next 12 months")}
                        </Button>
                    </div>
                </div>

                <div className="flex flex-col gap-3">
                    <p className="text-sm font-medium">{l("Einzelnen Tag ändern", "Change a single day")}</p>
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="w-44">
                            <DatePicker value={date} onChange={setDate} format="DD.MM.YYYY" />
                        </div>
                        <div className="flex items-center gap-2">
                            <Switch id="override-open" checked={open} onCheckedChange={setOpen} />
                            <Label htmlFor="override-open">{open ? l("Sonderöffnungszeit", "Special hours") : l("Geschlossen", "Closed")}</Label>
                        </div>
                    </div>
                    {open && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            {periods.map((range, i) => (
                                <div key={i} className="flex items-center gap-1.5">
                                    <Input type="time" aria-label={l("Beginn", "Start")} className="h-8 w-[8.5rem]" value={range.start}
                                        onChange={(e) => setPeriods(periods.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} />
                                    <span aria-hidden="true">–</span>
                                    <Input type="time" aria-label={l("Ende", "End")} className="h-8 w-[8.5rem]" value={range.end}
                                        onChange={(e) => setPeriods(periods.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} />
                                    {periods.length > 1 && (
                                        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={l("Zeitraum entfernen", "Remove time range")}
                                            onClick={() => setPeriods(periods.filter((_, j) => j !== i))}>
                                            <X />
                                        </Button>
                                    )}
                                </div>
                            ))}
                            {periods.length < 4 && (
                                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground"
                                    onClick={() => setPeriods([...periods, { start: "15:00", end: "18:00" }])}>
                                    <Plus />
                                    {l("Zeitraum", "Time range")}
                                </Button>
                            )}
                        </div>
                    )}
                    <div>
                        <Button type="button" onClick={() => void saveOverride()} disabled={saving}>
                            {saving && <Loader2 className="animate-spin" />}
                            {l("Ausnahme speichern", "Save exception")}
                        </Button>
                    </div>
                </div>

                {visible.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{l("Keine kommenden Ausnahmen.", "No upcoming exceptions.")}</p>
                ) : (
                    <ul className="divide-y rounded-lg border">
                        {visible.map((r) => {
                            const name = holidayName(r.date, state || undefined);
                            return (
                                <li key={r.date} className="flex items-center gap-3 px-3 py-2">
                                    <div className="min-w-0 flex-1">
                                        <span className="font-medium tabular-nums">{fmtDate(r.date)}</span>
                                        {name && <span className="ml-2 text-sm text-muted-foreground">{name}</span>}
                                    </div>
                                    {r.closed ? (
                                        <Badge variant="secondary">{l("Geschlossen", "Closed")}</Badge>
                                    ) : (
                                        <span className="text-sm tabular-nums">{formatRanges(rangesFromRow(r.periods))}</span>
                                    )}
                                    <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground"
                                        aria-label={l(`Ausnahme am ${fmtDate(r.date)} entfernen`, `Remove exception on ${fmtDate(r.date)}`)}
                                        onClick={() => void remove(r.date)}>
                                        <Trash2 />
                                    </Button>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {past.length > 0 && (
                    <button type="button" className="self-start text-sm text-muted-foreground underline-offset-4 hover:underline" onClick={() => setShowPast(!showPast)}>
                        {showPast ? l("Vergangene ausblenden", "Hide past") : l(`${past.length} vergangene anzeigen`, `Show ${past.length} past`)}
                    </button>
                )}
            </CardContent>
        </Card>
    );
}
