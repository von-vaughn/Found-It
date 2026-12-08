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

/** Formats a Date as local 24-hour HH:MM. */
export function localCurrentTime(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/** Normalizes an HH:MM(:SS) time string to zero-padded 24-hour HH:MM, or null if invalid. */
export function normalizeTimeHHMM(value?: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(trimmed);
  if (!match) return null;
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

/** Extracts YYYY-MM-DD and optional HH:MM from item date / dateTime / itemTime fields. */
export function extractItemDateAndTime(
  date?: string | null,
  dateTimeOrTime?: string | null,
): { date: string; time: string } {
  const trimmedDate = date?.trim() ?? "";
  const normalizedDate = /^\d{4}-\d{2}-\d{2}/.test(trimmedDate)
    ? trimmedDate.slice(0, 10)
    : "";
  const trimmedTime = dateTimeOrTime?.trim() ?? "";
  if (trimmedTime.includes("T")) {
    const [dtDate, dtTime] = trimmedTime.split("T");
    return {
      date: normalizedDate || (/^\d{4}-\d{2}-\d{2}$/.test(dtDate) ? dtDate : ""),
      time: normalizeTimeHHMM(dtTime?.slice(0, 5)) ?? "",
    };
  }
  return {
    date: normalizedDate,
    time: normalizeTimeHHMM(trimmedTime) ?? "",
  };
}

/** Returns true when (date, time) is strictly in the future relative to local now. */
export function isDateTimeInFuture(
  date?: string | null,
  time?: string | null,
  now = new Date(),
): boolean {
  const isoDate = date?.trim().slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const today = localTodayDate(now);
  if (isoDate > today) return true;
  if (isoDate < today) return false;
  const normalizedTime = normalizeTimeHHMM(time);
  if (!normalizedTime) return false;
  return normalizedTime > localCurrentTime(now);
}

/**
 * Returns true when (earlierDate, earlierTime) is strictly after (laterDate, laterTime).
 * Mirrors server-side `isLostAfterFound` chronology checks.
 */
export function isChronologicallyAfter(
  earlierDate?: string | null,
  earlierTime?: string | null,
  laterDate?: string | null,
  laterTime?: string | null,
): boolean {
  const d1 = earlierDate?.trim().slice(0, 10) ?? "";
  const d2 = laterDate?.trim().slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d1) || !/^\d{4}-\d{2}-\d{2}$/.test(d2)) {
    return false;
  }
  if (d1 > d2) return true;
  if (d1 < d2) return false;
  const t1 = normalizeTimeHHMM(earlierTime);
  const t2 = normalizeTimeHHMM(laterTime);
  if (!t1 || !t2) return false;
  return t1 > t2;
}

/** Computes the strictest maxTime (HH:MM) for a selected date against today and an optional upper-bound event. */
export function getMaxTimeForDate(
  selectedDate?: string | null,
  boundDate?: string | null,
  boundTime?: string | null,
  now = new Date(),
): string | undefined {
  const isoDate = selectedDate?.trim().slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return undefined;
  const candidates: string[] = [];
  if (isoDate === localTodayDate(now)) {
    candidates.push(localCurrentTime(now));
  }
  const boundIso = boundDate?.trim().slice(0, 10) ?? "";
  const boundHHMM = normalizeTimeHHMM(boundTime);
  if (boundIso && isoDate === boundIso && boundHHMM) {
    candidates.push(boundHHMM);
  }
  if (candidates.length === 0) return undefined;
  return candidates.sort()[0];
}

/** Computes the minTime (HH:MM) for a selected date when it matches an earlier-bound event date. */
export function getMinTimeForDate(
  selectedDate?: string | null,
  boundDate?: string | null,
  boundTime?: string | null,
): string | undefined {
  const isoDate = selectedDate?.trim().slice(0, 10) ?? "";
  const boundIso = boundDate?.trim().slice(0, 10) ?? "";
  if (!isoDate || !boundIso || isoDate !== boundIso) return undefined;
  return normalizeTimeHHMM(boundTime) ?? undefined;
}
