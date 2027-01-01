import { parseFlexibleDate } from "./parseUtils";
import { isoDayOrNull } from "@/lib/invoiceStatus";

/**
 * Service dates while data moves between files, Rechly web and Rechly Desktop:
 * a single date has no end, a period has both.
 */
export interface ServiceDates {
    delivery_date?: string;
    delivery_date_until?: string;
}

const GERMAN_MONTHS: Record<string, number> = {
    januar: 1, jan: 1, jaenner: 1, jänner: 1, january: 1,
    februar: 2, feb: 2, february: 2,
    maerz: 3, märz: 3, mrz: 3, mär: 3, mar: 3, march: 3,
    april: 4, apr: 4,
    mai: 5, may: 5,
    juni: 6, jun: 6, june: 6,
    juli: 7, jul: 7, july: 7,
    august: 8, aug: 8,
    september: 9, sep: 9, sept: 9,
    oktober: 10, okt: 10, oct: 10, october: 10,
    november: 11, nov: 11,
    dezember: 12, dez: 12, dec: 12, december: 12,
};

/** One date as people write it in a service period cell. */
const DATE_PATTERN = "\\d{1,2}\\.\\d{1,2}\\.\\d{2,4}|\\d{1,2}/\\d{1,2}/\\d{4}|\\d{4}-\\d{2}-\\d{2}|\\d{4}/\\d{1,2}/\\d{1,2}|\\d{8}";

/** A date in one of the formats above; null when it is no calendar day. */
export function parseStrictDate(raw: string): string | null {
    const text = raw.trim();
    return new RegExp(`^(?:${DATE_PATTERN})$`).test(text) ? isoDayOrNull(parseFlexibleDate(text, "invalid")) : null;
}

function wholeMonth(year: number, month: number): { start: string; end: string } | null {
    if (year < 1900 || year > 2999 || month < 1 || month > 12) return null;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const mm = String(month).padStart(2, "0");
    return { start: `${year}-${mm}-01`, end: `${year}-${mm}-${lastDay}` };
}

/**
 * Reads a service period ("Leistungszeitraum") written in one cell:
 * - a single date: "05.10.2026", "2026-10-05"
 * - a range: "01.10.2026-31.10.2026", "01.10.2026 bis 31.10.2026", "2026-10-01/2026-10-31"
 * - a whole month: "2026-10", "10/2026", "Oktober 2026", "Okt. 2026"
 * Returns null when the text is none of them.
 */
export function parseServicePeriod(raw: string): { start: string; end?: string } | null {
    const text = raw.trim().replace(/\s+/g, " ");
    const single = parseStrictDate(text);
    if (single) return { start: single };

    const range = text.match(new RegExp(`^(${DATE_PATTERN})\\s*(?:-|–|—|/|bis)\\s*(${DATE_PATTERN})$`, "i"));
    if (range) {
        const start = parseStrictDate(range[1]);
        const end = parseStrictDate(range[2]);
        return start && end ? { start, end } : null;
    }

    const isoMonth = text.match(/^(\d{4})-(\d{1,2})$/);
    if (isoMonth) return wholeMonth(Number(isoMonth[1]), Number(isoMonth[2]));
    const germanMonth = text.match(/^(\d{1,2})\s*[/.]\s*(\d{4})$/);
    if (germanMonth) return wholeMonth(Number(germanMonth[2]), Number(germanMonth[1]));
    const namedMonth = text.match(/^([a-zäöü]+)\.?\s+(\d{4})$/i);
    const month = namedMonth && GERMAN_MONTHS[namedMonth[1].toLocaleLowerCase("de")];
    return month ? wholeMonth(Number(namedMonth[2]), month) : null;
}

/** Service dates of an e-invoice or one of its lines. A complete period wins over a single delivery date. */
export function serviceDatesFromXml(start: string, end: string, delivered = ""): ServiceDates {
    const [from, until, single] = [start, end, delivered].map(parseStrictDate);
    if (from && until && until > from) return { delivery_date: from, delivery_date_until: until };
    const date = single ?? (until && until !== from ? null : from);
    return date ? { delivery_date: date } : {};
}

/**
 * Service dates of one CSV row from the columns "Leistungsdatum / Leistungszeitraum (von)"
 * and "Leistungszeitraum bis". Text that is no date is kept as written, so that the
 * import can name it instead of silently using another date. "-" counts as empty.
 */
export function serviceDatesFromCells(startCell: string, endCell: string): ServiceDates {
    const [startText, endText] = [startCell, endCell].map((cell) => (/[\p{L}\p{N}]/u.test(cell) ? cell.trim() : ""));
    const start = parseServicePeriod(startText);
    const end = parseServicePeriod(endText);
    const from = start?.start ?? startText;
    const until = (end ? end.end ?? end.start : endText) || start?.end;
    // Only an end date: that is the one date known.
    if (!from) return until ? { delivery_date: until } : {};
    return { delivery_date: from, ...(until ? { delivery_date_until: until } : {}) };
}

/** The period that covers all lines. A date that could not be read wins, so that it is reported. */
export function coveringServiceDates(lines: ServiceDates[]): ServiceDates {
    const unreadable = lines.find((line) =>
        [line.delivery_date, line.delivery_date_until].some((day) => day && !isoDayOrNull(day)) ||
        (line.delivery_date && line.delivery_date_until && line.delivery_date_until < line.delivery_date));
    if (unreadable) return { delivery_date: unreadable.delivery_date, delivery_date_until: unreadable.delivery_date_until };
    const days = lines.flatMap((line) => [line.delivery_date, line.delivery_date_until]).filter((day) => day !== undefined).sort();
    if (days.length === 0) return {};
    const [first, last] = [days[0], days[days.length - 1]];
    return { delivery_date: first, ...(last !== first ? { delivery_date_until: last } : {}) };
}
