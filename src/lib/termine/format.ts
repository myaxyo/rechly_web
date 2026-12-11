/** Human-readable notice period: 120 → "2 Stunden", 1440 → "24 Stunden", 2880 → "2 Tage". */
export function formatNoticePeriod(minutes: number, lang: "de" | "en" = "de"): string {
    const de = lang === "de";
    const unit = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    if (minutes >= 2880 && minutes % 1440 === 0)
        return unit(minutes / 1440, de ? "Tag" : "day", de ? "Tage" : "days");
    if (minutes >= 60 && minutes % 60 === 0)
        return unit(minutes / 60, de ? "Stunde" : "hour", de ? "Stunden" : "hours");
    return unit(minutes, de ? "Minute" : "minute", de ? "Minuten" : "minutes");
}
