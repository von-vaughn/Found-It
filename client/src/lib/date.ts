/** Formats a Date as local YYYY-MM-DD (avoids UTC off-by-one near midnight). */
export function localTodayDate(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Parses an item's timestamp, falling back to calendar date when time is absent. */
export function parseItemEventDate(
  dateTime?: string,
  date?: string,
): { eventDate: Date | null; hasTime: boolean } {
  if (dateTime) {
    const parsed = new Date(dateTime);
    if (!Number.isNaN(parsed.getTime())) {
      return { eventDate: parsed, hasTime: true };
    }
  }
  if (date) {
    const parsed = new Date(`${date.slice(0, 10)}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return { eventDate: parsed, hasTime: false };
    }
  }
  return { eventDate: null, hasTime: false };
}

/** Formats an HH:MM (24-hour) string as a consistent 12-hour clock label (e.g. "16:30" -> "4:30 PM"). */
export function formatTime12Hour(value?: string | null): string {
  const trimmed = value?.trim();
  if (!trimmed) return "";
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(trimmed);
  if (!match) return trimmed;
  const hour24 = Number.parseInt(match[1], 10);
  const minute = match[2];
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute} ${period}`;
}
