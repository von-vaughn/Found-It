import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { localTodayDate } from "../lib/date";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

const POPOVER_WIDTH = 288;
const POPOVER_ESTIMATED_HEIGHT = 336;
const VIEWPORT_MARGIN = 8;
const POPOVER_GAP = 6;

interface ParsedDate {
  year: number;
  month: number; // 0-indexed (0-11)
  day: number;
}

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

function parseIsoDate(value?: string): ParsedDate | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const check = new Date(year, month, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function toIsoDate(year: number, month: number, day: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function formatDisplayDate(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(parsed.year, parsed.month, parsed.day));
}

function isDateDisabled(iso: string, min?: string, max?: string): boolean {
  if (min && iso < min) return true;
  if (max && iso > max) return true;
  return false;
}

function buildCalendarCells(year: number, month: number): CalendarCell[] {
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  const cells: CalendarCell[] = [];

  const prevYear = month === 0 ? year - 1 : year;
  const prevMonth = month === 0 ? 11 : month - 1;
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    cells.push({
      iso: toIsoDate(prevYear, prevMonth, day),
      day,
      inCurrentMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      iso: toIsoDate(year, month, day),
      day,
      inCurrentMonth: true,
    });
  }

  const nextYear = month === 11 ? year + 1 : year;
  const nextMonth = month === 11 ? 0 : month + 1;
  let nextDay = 1;
  while (cells.length < 42) {
    cells.push({
      iso: toIsoDate(nextYear, nextMonth, nextDay),
      day: nextDay,
      inCurrentMonth: false,
    });
    nextDay += 1;
  }

  return cells;
}

export interface DatePickerFieldProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-describedby"?: string;
}

interface PopoverPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
}

/** Custom calendar date picker using YYYY-MM-DD values, portaled to avoid modal clipping. */
export function DatePickerField({
  id,
  name,
  value,
  onChange,
  min,
  max,
  placeholder = "Select date",
  allowClear = false,
  disabled = false,
  className = "",
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: DatePickerFieldProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const todayIso = localTodayDate();
  const parsedValue = useMemo(() => parseIsoDate(value), [value]);
  const parsedToday = useMemo(() => parseIsoDate(todayIso)!, [todayIso]);
  const parsedMin = useMemo(() => parseIsoDate(min), [min]);
  const parsedMax = useMemo(() => parseIsoDate(max), [max]);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(
    () => parsedValue?.year ?? parsedToday.year,
  );
  const [viewMonth, setViewMonth] = useState(
    () => parsedValue?.month ?? parsedToday.month,
  );
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, window.innerWidth - width - VIEWPORT_MARGIN),
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openAbove =
      spaceBelow < POPOVER_ESTIMATED_HEIGHT + POPOVER_GAP &&
      spaceAbove > spaceBelow;

    if (openAbove) {
      setPosition({
        left,
        width,
        bottom: Math.max(VIEWPORT_MARGIN, window.innerHeight - rect.top + POPOVER_GAP),
      });
    } else {
      setPosition({
        left,
        width,
        top: Math.min(
          window.innerHeight - VIEWPORT_MARGIN,
          rect.bottom + POPOVER_GAP,
        ),
      });
    }
  }, []);

  const handleToggle = () => {
    if (disabled) return;
    if (!open) {
      const anchor =
        parsedValue ??
        (parsedMin && todayIso < min! ? parsedMin : null) ??
        (parsedMax && todayIso > max! ? parsedMax : null) ??
        parsedToday;
      setViewYear(anchor.year);
      setViewMonth(anchor.month);
      setPortalTarget(
        triggerRef.current?.closest("dialog") ?? document.body,
      );
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleReposition = () => {
      updatePosition();
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, updatePosition]);

  const cells = useMemo(
    () => buildCalendarCells(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const yearOptions = useMemo(() => {
    const baseMin = parsedMin?.year ?? parsedToday.year - 10;
    const baseMax = parsedMax?.year ?? parsedToday.year + 5;
    const startYear = Math.min(baseMin, viewYear, parsedValue?.year ?? baseMin);
    const endYear = Math.max(baseMax, viewYear, parsedValue?.year ?? baseMax);
    const years: number[] = [];
    for (let y = startYear; y <= endYear; y++) {
      years.push(y);
    }
    return years;
  }, [parsedMin, parsedMax, parsedToday.year, parsedValue, viewYear]);

  const canGoPrevMonth = useMemo(() => {
    if (!parsedMin) return true;
    const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
    const lastDayPrevMonth = new Date(prevYear, prevMonth + 1, 0).getDate();
    return toIsoDate(prevYear, prevMonth, lastDayPrevMonth) >= min!;
  }, [min, parsedMin, viewMonth, viewYear]);

  const canGoNextMonth = useMemo(() => {
    if (!parsedMax) return true;
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
    return toIsoDate(nextYear, nextMonth, 1) <= max!;
  }, [max, parsedMax, viewMonth, viewYear]);

  const isTodayDisabled = isDateDisabled(todayIso, min, max);
  const displayLabel = parsedValue ? formatDisplayDate(value) : "";
  const showClearButton = allowClear && Boolean(displayLabel) && !disabled;

  const handlePrevMonth = () => {
    if (!canGoPrevMonth) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNextMonth) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDate = (iso: string) => {
    if (isDateDisabled(iso, min, max)) return;
    onChange(iso);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleClear = () => {
    onChange("");
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="relative min-w-0">
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        className={`${className} flex items-center justify-between gap-2 text-left ${
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
        } ${showClearButton ? "pr-12" : ""}`}
      >
        <span
          className={`truncate ${
            displayLabel
              ? "text-neutral-900 dark:text-neutral-100"
              : "text-neutral-400 dark:text-neutral-500"
          }`}
        >
          {displayLabel || placeholder}
        </span>
        <Calendar
          className={`h-4 w-4 shrink-0 text-neutral-400 dark:text-neutral-500 ${
            showClearButton ? "invisible" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {showClearButton && (
        <div className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center gap-1">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              handleClear();
            }}
            aria-label="Clear date"
            className="pointer-events-auto flex h-5 w-5 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <Calendar
            className="h-4 w-4 shrink-0 text-neutral-400 dark:text-neutral-500"
            aria-hidden="true"
          />
        </div>
      )}

      {open &&
        portalTarget &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Choose date"
            style={{
              position: "fixed",
              left: position.left,
              width: position.width,
              top: position.top,
              bottom: position.bottom,
              zIndex: 9999,
            }}
            className="rounded-xl border border-neutral-200 bg-white p-3 shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
          >
            {/* Month / Year navigation */}
            <div className="mb-2.5 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                disabled={!canGoPrevMonth}
                aria-label="Previous month"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-neutral-600 transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-35 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="flex items-center gap-1">
                <select
                  aria-label="Month"
                  value={viewMonth}
                  onChange={(event) => setViewMonth(Number(event.target.value))}
                  className="cursor-pointer rounded-md bg-transparent px-1.5 py-1 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-100 focus:outline-none dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
                >
                  {MONTH_NAMES.map((monthLabel, index) => (
                    <option key={monthLabel} value={index}>
                      {monthLabel}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Year"
                  value={viewYear}
                  onChange={(event) => setViewYear(Number(event.target.value))}
                  className="cursor-pointer rounded-md bg-transparent px-1.5 py-1 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-100 focus:outline-none dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
                >
                  {yearOptions.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                disabled={!canGoNextMonth}
                aria-label="Next month"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-neutral-600 transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-35 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Weekday headers */}
            <div className="mb-1 grid grid-cols-7 text-center">
              {WEEKDAYS.map((weekday) => (
                <span
                  key={weekday}
                  className="py-1 text-[11px] font-medium text-neutral-400 dark:text-neutral-500"
                >
                  {weekday}
                </span>
              ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {cells.map((cell) => {
                const isSelected = value === cell.iso;
                const isToday = todayIso === cell.iso;
                const cellDisabled = isDateDisabled(cell.iso, min, max);

                let cellStyle =
                  "text-neutral-800 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800";
                if (isSelected) {
                  cellStyle =
                    "bg-[#E5192D] font-semibold text-white shadow-xs hover:bg-[#c91426]";
                } else if (cellDisabled) {
                  cellStyle =
                    "cursor-not-allowed text-neutral-300 dark:text-neutral-700";
                } else if (isToday) {
                  cellStyle =
                    "font-semibold text-[#E5192D] ring-1 ring-inset ring-[#E5192D]/45 hover:bg-neutral-100 dark:text-red-400 dark:hover:bg-neutral-800";
                } else if (!cell.inCurrentMonth) {
                  cellStyle =
                    "text-neutral-400/70 hover:bg-neutral-100/70 dark:text-neutral-600 dark:hover:bg-neutral-800/70";
                }

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={cellDisabled}
                    onClick={() => handleSelectDate(cell.iso)}
                    aria-label={formatDisplayDate(cell.iso)}
                    aria-pressed={isSelected}
                    className={`flex h-8 w-full items-center justify-center rounded-lg text-xs font-medium transition-colors ${
                      cellDisabled ? "" : "cursor-pointer"
                    } ${cellStyle}`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer actions */}
            <div className="mt-2.5 flex items-center justify-between border-t border-neutral-100 pt-2 dark:border-neutral-800">
              <button
                type="button"
                disabled={isTodayDisabled}
                onClick={() => handleSelectDate(todayIso)}
                className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-[#E5192D] transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                Today
              </button>
              {allowClear && (
                <button
                  type="button"
                  disabled={!value}
                  onClick={handleClear}
                  className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                >
                  Clear
                </button>
              )}
            </div>
          </div>,
          portalTarget,
        )}
    </div>
  );
}
