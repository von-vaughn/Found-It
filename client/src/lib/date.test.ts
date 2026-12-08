import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractItemDateAndTime,
  formatTime12Hour,
  getMaxTimeForDate,
  getMinTimeForDate,
  isChronologicallyAfter,
  isDateTimeInFuture,
  localTodayDate,
  parseItemEventDate,
} from "./date.ts";

describe("localTodayDate", () => {
  it("formats local calendar date without shifting early-morning UTC+8 hours to previous day", () => {
    // 2026-03-15 00:30 local time in UTC+8 is 2026-03-14 16:30Z.
    const localAfterMidnight = new Date(2026, 2, 15, 0, 30, 0);
    assert.equal(localTodayDate(localAfterMidnight), "2026-03-15");
  });
});

describe("parseItemEventDate", () => {
  it("uses full timestamp when dateTime is valid", () => {
    const { eventDate, hasTime } = parseItemEventDate(
      "2026-03-15T14:30:00",
      "2026-03-15",
    );
    assert.ok(eventDate instanceof Date);
    assert.equal(hasTime, true);
  });

  it("falls back to calendar date when dateTime is absent", () => {
    const { eventDate, hasTime } = parseItemEventDate(undefined, "2026-03-15");
    assert.ok(eventDate instanceof Date);
    assert.equal(eventDate.getFullYear(), 2026);
    assert.equal(eventDate.getMonth(), 2);
    assert.equal(eventDate.getDate(), 15);
    assert.equal(hasTime, false);
  });

  it("returns null when both dateTime and date are missing or invalid", () => {
    const { eventDate, hasTime } = parseItemEventDate("invalid", "");
    assert.equal(eventDate, null);
    assert.equal(hasTime, false);
  });
});

describe("formatTime12Hour", () => {
  it("converts 24-hour HH:MM strings into 12-hour AM/PM labels", () => {
    assert.equal(formatTime12Hour("00:05"), "12:05 AM");
    assert.equal(formatTime12Hour("09:30"), "9:30 AM");
    assert.equal(formatTime12Hour("12:00"), "12:00 PM");
    assert.equal(formatTime12Hour("16:30"), "4:30 PM");
    assert.equal(formatTime12Hour("21:15:00"), "9:15 PM");
  });

  it("handles empty or already-formatted strings gracefully", () => {
    assert.equal(formatTime12Hour(""), "");
    assert.equal(formatTime12Hour(null), "");
    assert.equal(formatTime12Hour("4:10 PM"), "4:10 PM");
  });
});

describe("date/time chronology helpers", () => {
  it("detects future dates and future times on today", () => {
    const now = new Date(2026, 11, 8, 13, 30, 0); // 2026-12-08 13:30
    assert.equal(isDateTimeInFuture("2026-12-09", "08:00", now), true);
    assert.equal(isDateTimeInFuture("2026-12-08", "13:31", now), true);
    assert.equal(isDateTimeInFuture("2026-12-08", "13:30", now), false);
    assert.equal(isDateTimeInFuture("2026-12-08", "09:15", now), false);
    assert.equal(isDateTimeInFuture("2026-12-07", "23:59", now), false);
  });

  it("compares lost vs found chronology accurately", () => {
    assert.equal(
      isChronologicallyAfter("2026-12-08", "14:00", "2026-12-08", "13:00"),
      true,
    );
    assert.equal(
      isChronologicallyAfter("2026-12-08", "13:00", "2026-12-08", "13:00"),
      false,
    );
    assert.equal(
      isChronologicallyAfter("2026-12-09", "08:00", "2026-12-08", "20:00"),
      true,
    );
    assert.equal(
      isChronologicallyAfter("2026-12-07", "20:00", "2026-12-08", "08:00"),
      false,
    );
  });

  it("computes min/max time bounds for boundary dates", () => {
    const now = new Date(2026, 11, 8, 15, 0, 0);
    assert.equal(
      getMaxTimeForDate("2026-12-08", "2026-12-08", "12:30", now),
      "12:30",
    );
    assert.equal(
      getMaxTimeForDate("2026-12-08", "2026-12-08", "17:00", now),
      "15:00",
    );
    assert.equal(
      getMaxTimeForDate("2026-12-07", "2026-12-08", "12:30", now),
      undefined,
    );
    assert.equal(
      getMinTimeForDate("2026-12-08", "2026-12-08", "09:45"),
      "09:45",
    );
    assert.equal(
      getMinTimeForDate("2026-12-09", "2026-12-08", "09:45"),
      undefined,
    );
    assert.deepEqual(
      extractItemDateAndTime("2026-12-08", "2026-12-08T09:15:00"),
      { date: "2026-12-08", time: "09:15" },
    );
  });
});
