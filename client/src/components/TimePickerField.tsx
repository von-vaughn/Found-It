import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Clock, X } from "lucide-react";
import { formatTime12Hour, normalizeTimeHHMM } from "../lib/date";

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const MINUTES = Array.from({ length: 60 }, (_, index) => index);
const PERIODS = ["AM", "PM"] as const;

type Period = (typeof PERIODS)[number];

const POPOVER_WIDTH = 256;
const POPOVER_ESTIMATED_HEIGHT = 284;
const VIEWPORT_MARGIN = 8;
const POPOVER_GAP = 6;

interface ParsedTime12 {
  hour12: number; // 1-12
  minute: number; // 0-59
  period: Period;
}

function parseTime24(value?: string): ParsedTime12 | null {
  if (!value) return null;
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value.trim());
  if (!match) return null;
  const hour24 = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  const period: Period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { hour12, minute, period };
}

function toTime24(hour12: number, minute: number, period: Period): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  let hour24 = hour12 % 12;
  if (period === "PM") hour24 += 12;
  return `${pad(hour24)}:${pad(minute)}`;
}

function localCurrentTime24(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export interface TimePickerFieldProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  minTime?: string;
  maxTime?: string;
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

/** Custom 12-hour time picker emitting HH:MM (24h) values, portaled to avoid modal clipping. */
export function TimePickerField({
  id,
  name,
  value,
  onChange,
  minTime,
  maxTime,
  placeholder = "Select time",
  allowClear = false,
  disabled = false,
  className = "",
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: TimePickerFieldProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minuteListRef = useRef<HTMLDivElement>(null);

  const parsedValue = useMemo(() => parseTime24(value), [value]);

  const [open, setOpen] = useState(false);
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
        bottom: Math.max(
          VIEWPORT_MARGIN,
          window.innerHeight - rect.top + POPOVER_GAP,
        ),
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
      setPortalTarget(triggerRef.current?.closest("dialog") ?? document.body);
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  // Center the active hour and minute items when opening
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const selectedHourEl = hourListRef.current?.querySelector<HTMLElement>(
        '[data-selected="true"]',
      );
      if (selectedHourEl && hourListRef.current) {
        hourListRef.current.scrollTop =
          selectedHourEl.offsetTop -
          hourListRef.current.clientHeight / 2 +
          selectedHourEl.clientHeight / 2;
      }
      const selectedMinuteEl = minuteListRef.current?.querySelector<HTMLElement>(
        '[data-selected="true"]',
      );
      if (selectedMinuteEl && minuteListRef.current) {
        minuteListRef.current.scrollTop =
          selectedMinuteEl.offsetTop -
          minuteListRef.current.clientHeight / 2 +
          selectedMinuteEl.clientHeight / 2;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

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

    const handleReposition = (event: Event) => {
      if (
        event.type === "scroll" &&
        popoverRef.current?.contains(event.target as Node)
      ) {
        return;
      }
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

  const normalizedMinTime = useMemo(
    () => normalizeTimeHHMM(minTime),
    [minTime],
  );
  const normalizedMaxTime = useMemo(
    () => normalizeTimeHHMM(maxTime),
    [maxTime],
  );

  const isTime24Disabled = useCallback(
    (time24: string) => {
      if (normalizedMinTime && time24 < normalizedMinTime) return true;
      if (normalizedMaxTime && time24 > normalizedMaxTime) return true;
      return false;
    },
    [normalizedMaxTime, normalizedMinTime],
  );

  const isPeriodDisabled = useCallback(
    (period: Period) => {
      const start = period === "AM" ? "00:00" : "12:00";
      const end = period === "AM" ? "11:59" : "23:59";
      if (normalizedMinTime && end < normalizedMinTime) return true;
      if (normalizedMaxTime && start > normalizedMaxTime) return true;
      return false;
    },
    [normalizedMaxTime, normalizedMinTime],
  );

  const isHourDisabled = useCallback(
    (hour12: number, period: Period) => {
      const start = toTime24(hour12, 0, period);
      const end = toTime24(hour12, 59, period);
      if (normalizedMinTime && end < normalizedMinTime) return true;
      if (normalizedMaxTime && start > normalizedMaxTime) return true;
      return false;
    },
    [normalizedMaxTime, normalizedMinTime],
  );

  const clampTime24 = useCallback(
    (hour12: number, minute: number, period: Period): string => {
      let candidate = toTime24(hour12, minute, period);
      if (normalizedMinTime && candidate < normalizedMinTime) {
        candidate = normalizedMinTime;
      }
      if (normalizedMaxTime && candidate > normalizedMaxTime) {
        candidate = normalizedMaxTime;
      }
      return candidate;
    },
    [normalizedMaxTime, normalizedMinTime],
  );

  const fallback = useMemo(() => {
    const now24 = localCurrentTime24();
    const clampedNow =
      normalizedMinTime && now24 < normalizedMinTime
        ? normalizedMinTime
        : normalizedMaxTime && now24 > normalizedMaxTime
          ? normalizedMaxTime
          : now24;
    const base = parseTime24(clampedNow)!;
    return {
      hour12: parsedValue?.hour12 ?? base.hour12,
      minute: parsedValue?.minute ?? base.minute,
      period: parsedValue?.period ?? base.period,
    };
  }, [normalizedMaxTime, normalizedMinTime, parsedValue]);

  const now24 = localCurrentTime24();
  const isNowDisabled = isTime24Disabled(now24);
  const displayLabel = parsedValue ? formatTime12Hour(value) : "";
  const showClearButton = allowClear && Boolean(displayLabel) && !disabled;

  const handleSelectHour = (hour12: number) => {
    if (isHourDisabled(hour12, fallback.period)) return;
    onChange(clampTime24(hour12, fallback.minute, fallback.period));
  };

  const handleSelectMinute = (minute: number) => {
    const candidate = toTime24(fallback.hour12, minute, fallback.period);
    if (isTime24Disabled(candidate)) return;
    onChange(candidate);
  };

  const handleSelectPeriod = (period: Period) => {
    if (isPeriodDisabled(period)) return;
    onChange(clampTime24(fallback.hour12, fallback.minute, period));
  };

  const handleSelectNow = () => {
    const current = localCurrentTime24();
    if (isTime24Disabled(current)) return;
    onChange(current);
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
        <Clock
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
            aria-label="Clear time"
            className="pointer-events-auto flex h-5 w-5 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <Clock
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
            aria-label="Choose time"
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
            {/* Column labels */}
            <div className="mb-1.5 grid grid-cols-3 gap-1.5 text-center">
              <span className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                Hour
              </span>
              <span className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                Min
              </span>
              <span className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                Period
              </span>
            </div>

            {/* 3-column time selector */}
            <div className="grid grid-cols-3 gap-1.5">
              {/* Hours */}
              <div
                ref={hourListRef}
                role="listbox"
                aria-label="Hour"
                className="relative flex h-48 flex-col gap-0.5 overflow-y-auto pr-0.5"
              >
                {HOURS_12.map((hour) => {
                  const isSelected = parsedValue?.hour12 === hour;
                  const hourDisabled = isHourDisabled(hour, fallback.period);
                  return (
                    <button
                      key={hour}
                      type="button"
                      role="option"
                      disabled={hourDisabled}
                      aria-selected={isSelected}
                      data-selected={isSelected ? "true" : undefined}
                      onClick={() => handleSelectHour(hour)}
                      className={`flex h-8 shrink-0 items-center justify-center rounded-lg text-xs font-medium transition-colors ${
                        isSelected
                          ? "cursor-pointer bg-[#E5192D] font-semibold text-white shadow-xs hover:bg-[#c91426]"
                          : hourDisabled
                            ? "cursor-not-allowed text-neutral-300 dark:text-neutral-700"
                            : "cursor-pointer text-neutral-800 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      }`}
                    >
                      {String(hour).padStart(2, "0")}
                    </button>
                  );
                })}
              </div>

              {/* Minutes */}
              <div
                ref={minuteListRef}
                role="listbox"
                aria-label="Minute"
                className="relative flex h-48 flex-col gap-0.5 overflow-y-auto border-x border-neutral-100 px-1 dark:border-neutral-800"
              >
                {MINUTES.map((minute) => {
                  const isSelected = parsedValue?.minute === minute;
                  const minuteDisabled = isTime24Disabled(
                    toTime24(fallback.hour12, minute, fallback.period),
                  );
                  return (
                    <button
                      key={minute}
                      type="button"
                      role="option"
                      disabled={minuteDisabled}
                      aria-selected={isSelected}
                      data-selected={isSelected ? "true" : undefined}
                      onClick={() => handleSelectMinute(minute)}
                      className={`flex h-8 shrink-0 items-center justify-center rounded-lg text-xs font-medium transition-colors ${
                        isSelected
                          ? "cursor-pointer bg-[#E5192D] font-semibold text-white shadow-xs hover:bg-[#c91426]"
                          : minuteDisabled
                            ? "cursor-not-allowed text-neutral-300 dark:text-neutral-700"
                            : "cursor-pointer text-neutral-800 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      }`}
                    >
                      {String(minute).padStart(2, "0")}
                    </button>
                  );
                })}
              </div>

              {/* AM / PM */}
              <div
                role="listbox"
                aria-label="AM or PM"
                className="flex h-48 flex-col gap-1"
              >
                {PERIODS.map((period) => {
                  const isSelected = parsedValue?.period === period;
                  const periodDisabled = isPeriodDisabled(period);
                  return (
                    <button
                      key={period}
                      type="button"
                      role="option"
                      disabled={periodDisabled}
                      aria-selected={isSelected}
                      onClick={() => handleSelectPeriod(period)}
                      className={`flex h-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold transition-colors ${
                        isSelected
                          ? "cursor-pointer bg-[#E5192D] text-white shadow-xs hover:bg-[#c91426]"
                          : periodDisabled
                            ? "cursor-not-allowed text-neutral-300 dark:text-neutral-700"
                            : "cursor-pointer text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                      }`}
                    >
                      {period}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer actions */}
            <div className="mt-2.5 flex items-center justify-between border-t border-neutral-100 pt-2 dark:border-neutral-800">
              <button
                type="button"
                disabled={isNowDisabled}
                onClick={handleSelectNow}
                className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-[#E5192D] transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                Now
              </button>
              <div className="flex items-center gap-1">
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
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className="cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          portalTarget,
        )}
    </div>
  );
}
