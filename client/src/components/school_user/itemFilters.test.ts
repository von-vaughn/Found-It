import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Item } from "../../data/mockItems.ts";
import { applyAdvancedFilters, defaultFilters } from "./itemFilters.ts";

function makeItem(overrides: Partial<Item> & Pick<Item, "id">): Item {
  return {
    id: overrides.id,
    title: overrides.title ?? overrides.id,
    type: overrides.type ?? "found",
    category: overrides.category ?? "electronics",
    location: overrides.location ?? "Main Library",
    date: overrides.date ?? "2026-04-15",
    dateTime: overrides.dateTime,
    timeAgo: "1h ago",
    image: "",
    description: "Sample item",
    status: "active",
    contactName: "Sample User",
    color: overrides.color,
    building: overrides.building,
  };
}

describe("applyAdvancedFilters dateTimeFrom", () => {
  it("parses date-only dateTimeFrom at local midnight so early-morning local items on that date match", () => {
    const earlyMorningItem = makeItem({
      id: "early-morning",
      date: "2026-04-15",
      dateTime: "2026-04-15T01:30:00",
    });
    const previousDayLateItem = makeItem({
      id: "prev-day-late",
      date: "2026-04-14",
      dateTime: "2026-04-14T23:59:00",
    });
    const dateOnlySameDayItem = makeItem({
      id: "date-only-same-day",
      date: "2026-04-15",
    });
    const dateOnlyPrevDayItem = makeItem({
      id: "date-only-prev-day",
      date: "2026-04-14",
    });

    const results = applyAdvancedFilters(
      [
        earlyMorningItem,
        previousDayLateItem,
        dateOnlySameDayItem,
        dateOnlyPrevDayItem,
      ],
      {
        ...defaultFilters,
        dateTimeFrom: "2026-04-15",
      },
    );

    assert.deepEqual(
      results.map((item) => item.id),
      ["early-morning", "date-only-same-day"],
    );
  });

  it("respects datetime-local filters with explicit time", () => {
    const before = makeItem({
      id: "before",
      date: "2026-04-15",
      dateTime: "2026-04-15T08:00:00",
    });
    const after = makeItem({
      id: "after",
      date: "2026-04-15",
      dateTime: "2026-04-15T10:00:00",
    });

    const results = applyAdvancedFilters([before, after], {
      ...defaultFilters,
      dateTimeFrom: "2026-04-15T09:00",
    });

    assert.deepEqual(
      results.map((item) => item.id),
      ["after"],
    );
  });
});
