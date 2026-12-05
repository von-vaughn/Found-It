import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatTime12Hour, localTodayDate, parseItemEventDate } from "./date.ts";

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
