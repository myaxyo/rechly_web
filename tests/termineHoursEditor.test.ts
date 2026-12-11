import test from "node:test";
import assert from "node:assert/strict";
import {
    dayPayload,
    easterSunday,
    germanHolidays,
    holidayName,
    upcomingHolidays,
    validateDay,
    weekFromRows,
    workdayPreset,
} from "../src/lib/termine/hoursEditor";

test("stored rows become a Monday-first week; missing days are closed", () => {
    const week = weekFromRows([
        { kind: "week", day: "1", closed: false, periods: '[{"start":"09:00","end":"17:00"}]', breaks: '[{"start":"12:00","end":"13:00"}]' },
        { kind: "week", day: "3", closed: false, periods: "[]", breaks: "[]" },
        { kind: "override", date: "2026-12-24", closed: true, periods: "[]", breaks: "[]" },
    ]);
    assert.deepEqual(week["1"], {
        open: true,
        periods: [{ start: "09:00", end: "17:00" }],
        breaks: [{ start: "12:00", end: "13:00" }],
    });
    // An "open" row without hours was never bookable; show it as closed.
    assert.equal(week["3"].open, false);
    assert.equal(week["0"].open, false);
    assert.equal(Object.keys(week).length, 7);
});

test("an open day needs valid, non-overlapping hours with breaks inside them", () => {
    assert.equal(validateDay(workdayPreset()), null);
    assert.equal(validateDay({ open: true, periods: [], breaks: [] }), "no-periods");
    assert.equal(validateDay({ open: true, periods: [{ start: "9:00", end: "17:00" }], breaks: [] }), "invalid-time");
    assert.equal(validateDay({ open: true, periods: [{ start: "17:00", end: "09:00" }], breaks: [] }), "end-before-start");
    assert.equal(
        validateDay({ open: true, periods: [{ start: "09:00", end: "13:00" }, { start: "12:00", end: "18:00" }], breaks: [] }),
        "overlap",
    );
    assert.equal(
        validateDay({ open: true, periods: [{ start: "09:00", end: "17:00" }], breaks: [{ start: "16:30", end: "18:00" }] }),
        "break-outside",
    );
    assert.equal(validateDay({ open: false, periods: [], breaks: [] }), null);
});

test("closed days are sent without hours", () => {
    assert.deepEqual(dayPayload("6", { open: false, periods: [{ start: "09:00", end: "12:00" }], breaks: [] }), {
        kind: "week",
        day: "6",
        closed: true,
        periods: [],
        breaks: [],
    });
});

test("Easter Sunday matches known dates", () => {
    assert.equal(easterSunday(2024), "2024-03-31");
    assert.equal(easterSunday(2025), "2025-04-20");
    assert.equal(easterSunday(2026), "2026-04-05");
    assert.equal(easterSunday(2027), "2027-03-28");
});

test("holidays differ by state", () => {
    const by = germanHolidays(2026, "BY").map((h) => h.name);
    const hh = germanHolidays(2026, "HH").map((h) => h.name);
    assert.ok(by.includes("Fronleichnam") && by.includes("Heilige Drei Könige") && by.includes("Allerheiligen"));
    assert.ok(!hh.includes("Fronleichnam") && hh.includes("Reformationstag"));
    assert.equal(germanHolidays(2026, "BE").length, 10);
    assert.deepEqual(
        germanHolidays(2026, "SN").find((h) => h.name === "Buß- und Bettag"),
        { date: "2026-11-18", name: "Buß- und Bettag" },
    );
    assert.equal(germanHolidays(2026, "NW").find((h) => h.name === "Fronleichnam")?.date, "2026-06-04");
});

test("upcoming holidays span the year change", () => {
    const list = upcomingHolidays("2026-12-11", 30, "HH");
    assert.deepEqual(list.map((h) => h.date), ["2026-12-25", "2026-12-26", "2027-01-01"]);
    assert.equal(holidayName("2027-01-01"), "Neujahr");
    assert.equal(holidayName("2027-01-02"), undefined);
});
