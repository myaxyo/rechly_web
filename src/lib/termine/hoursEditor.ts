/**
 * Pure helpers for the working-hours editor: times stay "HH:MM" strings end
 * to end, so no date library has to parse them.
 */

export interface TimeRange {
    start: string;
    end: string;
}

export interface DayDraft {
    open: boolean;
    periods: TimeRange[];
    breaks: TimeRange[];
}

/** Keys "0".."6" (Sunday..Saturday), as stored in termine_hours.day. */
export type WeekDraft = Record<string, DayDraft>;

/** Monday first, the order people expect in a German week view. */
export const WEEK_ORDER = ["1", "2", "3", "4", "5", "6", "0"] as const;
export const WORKDAYS = ["1", "2", "3", "4", "5"] as const;

const WALL = /^([01]\d|2[0-3]):[0-5]\d$/;

export const closedDay = (): DayDraft => ({ open: false, periods: [], breaks: [] });

export function workdayPreset(start = "09:00", end = "17:00"): DayDraft {
    return { open: true, periods: [{ start, end }], breaks: [] };
}

function parseRanges(raw: unknown): TimeRange[] {
    try {
        const value = typeof raw === "string" ? JSON.parse(raw || "[]") : raw;
        if (!Array.isArray(value)) return [];
        return value
            .filter((p) => p && typeof p.start === "string" && typeof p.end === "string")
            .map((p) => ({ start: String(p.start).padStart(5, "0"), end: String(p.end).padStart(5, "0") }));
    } catch {
        return [];
    }
}

export interface HoursRowLike {
    kind: string;
    day?: string;
    date?: string;
    closed: boolean;
    periods: string;
    breaks: string;
}

/** Week draft from stored rows; days without a row are closed. */
export function weekFromRows(rows: HoursRowLike[]): WeekDraft {
    const week: WeekDraft = {};
    for (const day of WEEK_ORDER) week[day] = closedDay();
    for (const row of rows) {
        if (row.kind !== "week" || row.day === undefined || !(row.day in week)) continue;
        const periods = parseRanges(row.periods);
        week[row.day] = {
            open: !row.closed && periods.length > 0,
            periods,
            breaks: parseRanges(row.breaks),
        };
    }
    return week;
}

export function formatRanges(ranges: TimeRange[]): string {
    return ranges.map((r) => `${r.start}–${r.end}`).join(", ");
}

export function rangesFromRow(raw: string): TimeRange[] {
    return parseRanges(raw);
}

export type DayIssue =
    | "no-periods"
    | "invalid-time"
    | "end-before-start"
    | "overlap"
    | "break-outside";

const toMinutes = (wall: string) => Number(wall.slice(0, 2)) * 60 + Number(wall.slice(3, 5));

function rangeIssues(ranges: TimeRange[]): DayIssue | null {
    for (const r of ranges) {
        if (!WALL.test(r.start) || !WALL.test(r.end)) return "invalid-time";
        if (toMinutes(r.end) <= toMinutes(r.start)) return "end-before-start";
    }
    const sorted = [...ranges].sort((a, b) => a.start.localeCompare(b.start));
    if (sorted.some((r, i) => i > 0 && r.start < sorted[i - 1].end)) return "overlap";
    return null;
}

/** First problem of an open day, or null when it can be saved. */
export function validateDay(day: DayDraft): DayIssue | null {
    if (!day.open) return null;
    if (day.periods.length === 0) return "no-periods";
    const periodIssue = rangeIssues(day.periods);
    if (periodIssue) return periodIssue;
    const breakIssue = rangeIssues(day.breaks);
    if (breakIssue) return breakIssue;
    const inside = day.breaks.every((b) =>
        day.periods.some((p) => toMinutes(b.start) >= toMinutes(p.start) && toMinutes(b.end) <= toMinutes(p.end)),
    );
    return inside ? null : "break-outside";
}

/** Request body for POST /api/termine/hours. */
export function dayPayload(day: string, draft: DayDraft) {
    return {
        kind: "week" as const,
        day,
        closed: !draft.open,
        periods: draft.open ? draft.periods : [],
        breaks: draft.open ? draft.breaks : [],
    };
}

export const sameDay = (a: DayDraft, b: DayDraft) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------
// German public holidays
// ---------------------------------------------------------------------------

export const GERMAN_STATES = {
    BW: "Baden-Württemberg",
    BY: "Bayern",
    BE: "Berlin",
    BB: "Brandenburg",
    HB: "Bremen",
    HH: "Hamburg",
    HE: "Hessen",
    MV: "Mecklenburg-Vorpommern",
    NI: "Niedersachsen",
    NW: "Nordrhein-Westfalen",
    RP: "Rheinland-Pfalz",
    SL: "Saarland",
    SN: "Sachsen",
    ST: "Sachsen-Anhalt",
    SH: "Schleswig-Holstein",
    TH: "Thüringen",
} as const;

export type GermanState = keyof typeof GERMAN_STATES;

export interface Holiday {
    date: string;
    name: string;
}

const iso = (year: number, month: number, day: number) =>
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

function addDays(date: string, days: number): string {
    const d = new Date(`${date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

/** Easter Sunday (Gregorian calendar, anonymous algorithm). */
export function easterSunday(year: number): string {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return iso(year, month, day);
}

/**
 * Statutory public holidays of a German state. Holidays that only apply in
 * some municipalities (e.g. Mariä Himmelfahrt in parts of Bavaria) are left
 * out; they can still be added as a single date.
 */
export function germanHolidays(year: number, state: GermanState): Holiday[] {
    const easter = easterSunday(year);
    const list: Array<Holiday & { states?: GermanState[] }> = [
        { date: iso(year, 1, 1), name: "Neujahr" },
        { date: iso(year, 1, 6), name: "Heilige Drei Könige", states: ["BW", "BY", "ST"] },
        { date: iso(year, 3, 8), name: "Internationaler Frauentag", states: ["BE", "MV"] },
        { date: addDays(easter, -2), name: "Karfreitag" },
        { date: easter, name: "Ostersonntag", states: ["BB"] },
        { date: addDays(easter, 1), name: "Ostermontag" },
        { date: iso(year, 5, 1), name: "Tag der Arbeit" },
        { date: addDays(easter, 39), name: "Christi Himmelfahrt" },
        { date: addDays(easter, 49), name: "Pfingstsonntag", states: ["BB"] },
        { date: addDays(easter, 50), name: "Pfingstmontag" },
        { date: addDays(easter, 60), name: "Fronleichnam", states: ["BW", "BY", "HE", "NW", "RP", "SL"] },
        { date: iso(year, 8, 15), name: "Mariä Himmelfahrt", states: ["SL"] },
        { date: iso(year, 9, 20), name: "Weltkindertag", states: ["TH"] },
        { date: iso(year, 10, 3), name: "Tag der Deutschen Einheit" },
        {
            date: iso(year, 10, 31),
            name: "Reformationstag",
            states: ["BB", "HB", "HH", "MV", "NI", "SN", "ST", "SH", "TH"],
        },
        { date: iso(year, 11, 1), name: "Allerheiligen", states: ["BW", "BY", "NW", "RP", "SL"] },
        { date: repentanceDay(year), name: "Buß- und Bettag", states: ["SN"] },
        { date: iso(year, 12, 25), name: "1. Weihnachtstag" },
        { date: iso(year, 12, 26), name: "2. Weihnachtstag" },
    ];
    return list
        .filter((h) => !h.states || h.states.includes(state))
        .map(({ date, name }) => ({ date, name }))
        .sort((a, b) => a.date.localeCompare(b.date));
}

/** Buß- und Bettag: the Wednesday before 23 November. */
function repentanceDay(year: number): string {
    const nov22 = new Date(Date.UTC(year, 10, 22, 12));
    const back = (nov22.getUTCDay() - 3 + 7) % 7;
    nov22.setUTCDate(nov22.getUTCDate() - back);
    return nov22.toISOString().slice(0, 10);
}

/** Holidays from `fromDate` (inclusive) for the given number of days. */
export function upcomingHolidays(fromDate: string, days: number, state: GermanState): Holiday[] {
    const until = addDays(fromDate, days);
    const firstYear = Number(fromDate.slice(0, 4));
    const lastYear = Number(until.slice(0, 4));
    const out: Holiday[] = [];
    for (let year = firstYear; year <= lastYear; year++) {
        for (const h of germanHolidays(year, state)) {
            if (h.date >= fromDate && h.date < until) out.push(h);
        }
    }
    return out;
}

/** Name of a holiday on that date in any state, for labelling stored closures. */
export function holidayName(date: string, state?: GermanState): string | undefined {
    const year = Number(date.slice(0, 4));
    if (!Number.isFinite(year)) return undefined;
    const states = state ? [state] : (Object.keys(GERMAN_STATES) as GermanState[]);
    for (const s of states) {
        const hit = germanHolidays(year, s).find((h) => h.date === date);
        if (hit) return hit.name;
    }
    return undefined;
}
