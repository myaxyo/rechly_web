"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Loader2, Plus, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/contexts/LanguageContext";
import { post } from "@/lib/termine/client";
import {
    WEEK_ORDER,
    WORKDAYS,
    dayPayload,
    sameDay,
    validateDay,
    weekFromRows,
    workdayPreset,
    type DayDraft,
    type DayIssue,
    type HoursRowLike,
    type TimeRange,
    type WeekDraft,
} from "@/lib/termine/hoursEditor";
import { cn } from "@/lib/utils";

const DAY_DE: Record<string, string> = { "0": "Sonntag", "1": "Montag", "2": "Dienstag", "3": "Mittwoch", "4": "Donnerstag", "5": "Freitag", "6": "Samstag" };
const DAY_EN: Record<string, string> = { "0": "Sunday", "1": "Monday", "2": "Tuesday", "3": "Wednesday", "4": "Thursday", "5": "Friday", "6": "Saturday" };

function RangeRow({
    range,
    onChange,
    onRemove,
    label,
    removeLabel,
}: {
    range: TimeRange;
    onChange: (range: TimeRange) => void;
    onRemove: () => void;
    label: string;
    removeLabel: string;
}) {
    return (
        <div className="flex items-center gap-1.5">
            <Input
                type="time"
                aria-label={`${label}: Beginn`}
                className="h-8 w-[8.5rem]"
                value={range.start}
                onChange={(e) => onChange({ ...range, start: e.target.value })}
            />
            <span aria-hidden="true">–</span>
            <Input
                type="time"
                aria-label={`${label}: Ende`}
                className="h-8 w-[8.5rem]"
                value={range.end}
                onChange={(e) => onChange({ ...range, end: e.target.value })}
            />
            <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={removeLabel} onClick={onRemove}>
                <X />
            </Button>
        </div>
    );
}

/** Whole-week opening hours with breaks; every changed day is saved in one go. */
export default function WeeklyHoursEditor({ rows, onSaved }: { rows: HoursRowLike[]; onSaved: () => void | Promise<void> }) {
    const { language } = useLanguage();
    const de = language === "de";
    const l = (german: string, english: string) => (de ? german : english);
    const dayName = de ? DAY_DE : DAY_EN;

    const stored = useMemo(() => weekFromRows(rows), [rows]);
    const [week, setWeek] = useState<WeekDraft>(stored);
    const [saving, setSaving] = useState(false);
    const [showErrors, setShowErrors] = useState(false);
    useEffect(() => setWeek(stored), [stored]);

    const issues = useMemo(() => {
        const out: Record<string, DayIssue> = {};
        for (const day of WEEK_ORDER) {
            const issue = validateDay(week[day]);
            if (issue) out[day] = issue;
        }
        return out;
    }, [week]);
    const changedDays = WEEK_ORDER.filter((day) => !sameDay(week[day], stored[day]));
    const nothingConfigured = WEEK_ORDER.every((day) => !stored[day].open);

    const issueText: Record<DayIssue, string> = {
        "no-periods": l("Bitte Öffnungszeiten eintragen oder den Tag schließen.", "Add opening hours or close the day."),
        "invalid-time": l("Bitte vollständige Uhrzeiten eintragen.", "Please enter complete times."),
        "end-before-start": l("Das Ende muss nach dem Beginn liegen.", "The end must be after the start."),
        overlap: l("Zeiträume überschneiden sich.", "Time ranges overlap."),
        "break-outside": l("Pausen müssen innerhalb der Öffnungszeiten liegen.", "Breaks must be within opening hours."),
    };

    const update = (day: string, next: DayDraft) => setWeek((w) => ({ ...w, [day]: next }));

    const applyPreset = () => {
        setWeek((w) => {
            const next = { ...w };
            for (const day of WORKDAYS) next[day] = workdayPreset();
            return next;
        });
    };

    const copyToWorkdays = (from: string) => {
        setWeek((w) => {
            const next = { ...w };
            for (const day of WORKDAYS) next[day] = structuredClone(w[from]);
            return next;
        });
        toast.success(l("Auf Montag bis Freitag übertragen. Zum Übernehmen speichern.", "Copied to Monday–Friday. Save to apply."));
    };

    async function save() {
        if (Object.keys(issues).length > 0) {
            setShowErrors(true);
            toast.error(l("Bitte die markierten Tage prüfen.", "Please check the highlighted days."));
            return;
        }
        setSaving(true);
        try {
            for (const day of changedDays) await post("/api/termine/hours", dayPayload(day, week[day]));
            setShowErrors(false);
            toast.success(l("Wochenplan gespeichert.", "Weekly schedule saved."));
            await onSaved();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : l("Speichern fehlgeschlagen.", "Save failed."));
        } finally {
            setSaving(false);
        }
    }

    return (
        <Card className="dashboard-panel">
            <CardHeader>
                <CardTitle>{l("Öffnungszeiten", "Opening hours")}</CardTitle>
                <CardAction>
                    <Button type="button" variant="outline" size="sm" onClick={applyPreset}>
                        {l("Mo–Fr 09:00–17:00 eintragen", "Fill Mon–Fri 09:00–17:00")}
                    </Button>
                </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                {nothingConfigured && (
                    <p className="text-sm text-muted-foreground">
                        {l(
                            "Noch keine Öffnungszeiten: Ohne sie zeigt die Buchungsseite keine freien Termine.",
                            "No opening hours yet: without them the booking page shows no free times.",
                        )}
                    </p>
                )}
                <ul className="divide-y rounded-lg border">
                    {WEEK_ORDER.map((day) => {
                        const draft = week[day];
                        const issue = showErrors ? issues[day] : undefined;
                        return (
                            <li key={day} className={cn("flex flex-col gap-3 p-3 sm:flex-row sm:items-start", issue && "bg-destructive/5")}>
                                <div className="flex w-full items-center gap-3 sm:w-44 sm:shrink-0 sm:pt-1">
                                    <Switch
                                        id={`day-${day}`}
                                        checked={draft.open}
                                        onCheckedChange={(open) =>
                                            update(day, open ? (draft.periods.length ? { ...draft, open } : workdayPreset()) : { ...draft, open })
                                        }
                                    />
                                    <label htmlFor={`day-${day}`} className="font-medium">{dayName[day]}</label>
                                    {!draft.open && <span className="text-sm text-muted-foreground">{l("geschlossen", "closed")}</span>}
                                </div>
                                {draft.open && (
                                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                            {draft.periods.map((range, i) => (
                                                <RangeRow
                                                    key={`p${i}`}
                                                    range={range}
                                                    label={l("Öffnungszeit", "Opening time")}
                                                    removeLabel={l("Zeitraum entfernen", "Remove time range")}
                                                    onChange={(r) => update(day, { ...draft, periods: draft.periods.map((x, j) => (j === i ? r : x)) })}
                                                    onRemove={() => update(day, { ...draft, periods: draft.periods.filter((_, j) => j !== i) })}
                                                />
                                            ))}
                                        </div>
                                        {draft.breaks.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                                <span className="text-sm text-muted-foreground">{l("Pause", "Break")}</span>
                                                {draft.breaks.map((range, i) => (
                                                    <RangeRow
                                                        key={`b${i}`}
                                                        range={range}
                                                        label={l("Pause", "Break")}
                                                        removeLabel={l("Pause entfernen", "Remove break")}
                                                        onChange={(r) => update(day, { ...draft, breaks: draft.breaks.map((x, j) => (j === i ? r : x)) })}
                                                        onRemove={() => update(day, { ...draft, breaks: draft.breaks.filter((_, j) => j !== i) })}
                                                    />
                                                ))}
                                            </div>
                                        )}
                                        <div className="flex flex-wrap gap-1.5">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 px-2 text-muted-foreground"
                                                disabled={draft.periods.length >= 4}
                                                onClick={() => update(day, { ...draft, periods: [...draft.periods, { start: "14:00", end: "18:00" }] })}
                                            >
                                                <Plus />
                                                {l("Zeitraum", "Time range")}
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 px-2 text-muted-foreground"
                                                disabled={draft.breaks.length >= 4}
                                                onClick={() => update(day, { ...draft, breaks: [...draft.breaks, { start: "12:00", end: "13:00" }] })}
                                            >
                                                <Plus />
                                                {l("Pause", "Break")}
                                            </Button>
                                            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground" onClick={() => copyToWorkdays(day)}>
                                                <Copy />
                                                {l("Auf Mo–Fr übertragen", "Copy to Mon–Fri")}
                                            </Button>
                                        </div>
                                        {issue && <p className="text-sm text-destructive">{issueText[issue]}</p>}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
                <div className="flex flex-wrap items-center gap-3">
                    <Button type="button" onClick={() => void save()} disabled={saving || changedDays.length === 0}>
                        {saving ? <Loader2 className="animate-spin" /> : <Save />}
                        {l("Öffnungszeiten speichern", "Save opening hours")}
                    </Button>
                    {changedDays.length > 0 && (
                        <span className="text-sm text-muted-foreground">
                            {l("Nicht gespeicherte Änderungen", "Unsaved changes")}
                        </span>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
