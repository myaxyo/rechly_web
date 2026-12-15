/**
 * Calendar dates as "YYYY-MM-DD".
 *
 * `new Date().toISOString().slice(0, 10)` gives the UTC date, which in Germany is still
 * "yesterday" between midnight and 1 a.m. (2 a.m. in summer). Documents must carry the
 * local date, so use these helpers instead.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** The date in the browser's (or server process's) own time zone. */
export function localIsoDate(date: Date = new Date()): string {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The date in Germany, independent of the server's time zone. */
export function berlinIsoDate(date: Date = new Date()): string {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Berlin",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
}
