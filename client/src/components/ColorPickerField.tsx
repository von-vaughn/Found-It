import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Palette, X } from "lucide-react";

const NAMED_COLOR_HEX: Record<string, string> = {
  black: "#111111",
  white: "#FFFFFF",
  gray: "#6B7280",
  grey: "#6B7280",
  silver: "#C0C0C0",
  charcoal: "#374151",
  red: "#DC2626",
  crimson: "#DC143C",
  maroon: "#800000",
  burgundy: "#800020",
  rose: "#F43F5E",
  pink: "#EC4899",
  orange: "#F97316",
  amber: "#F59E0B",
  gold: "#D4AF37",
  yellow: "#EAB308",
  beige: "#D6C7B2",
  cream: "#FFFDD0",
  tan: "#D2B48C",
  khaki: "#C3B091",
  brown: "#78350F",
  green: "#16A34A",
  olive: "#65A30D",
  emerald: "#10B981",
  mint: "#6EE7B7",
  teal: "#0D9488",
  cyan: "#06B6D4",
  "sky blue": "#0EA5E9",
  "light blue": "#38BDF8",
  blue: "#2563EB",
  "royal blue": "#1D4ED8",
  "navy blue": "#1E3A5F",
  navy: "#1E3A5F",
  indigo: "#4F46E5",
  purple: "#9333EA",
  violet: "#7C3AED",
  lavender: "#A78BFA",
  magenta: "#D946EF",
};

function resolveColorHex(value?: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const normalized = trimmed.toLowerCase().replace(/\s+/g, " ");
  if (NAMED_COLOR_HEX[normalized]) return NAMED_COLOR_HEX[normalized];
  for (const [name, hex] of Object.entries(NAMED_COLOR_HEX)) {
    if (normalized.includes(name)) return hex;
  }
  return null;
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === r) h = 60 * (((g - b) / delta) % 6);
    else if (max === g) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - g) / delta + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : delta / max;
  const v = max;
  return { h: Math.round(h), s: Math.round(s * 100), v: Math.round(v * 100) };
}

function hsvToHex(h: number, s: number, v: number): string {
  const sNorm = Math.max(0, Math.min(100, s)) / 100;
  const vNorm = Math.max(0, Math.min(100, v)) / 100;
  const c = vNorm * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = vNorm - c;
  const [r, g, b]: [number, number, number] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

interface ColorPickerFieldProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-describedby"?: string;
}

const POPOVER_WIDTH = 288;
const POPOVER_HEIGHT = 250;

/** Custom FoundIt color picker with curated swatches, 2D spectrum pad, hue slider, and hex input. */
export function ColorPickerField({
  id,
  value,
  onChange,
  placeholder = "Pick a color",
  disabled = false,
  className = "",
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: ColorPickerFieldProps) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const spectrumRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(
    null,
  );

  const trimmed = value.trim();
  const resolvedHex = resolveColorHex(trimmed);
  const hasHex = Boolean(resolvedHex);

  const [hsv, setHsv] = useState<{ h: number; s: number; v: number }>(() =>
    hexToHsv(resolvedHex ?? "#E5192D"),
  );
  const [hexDraft, setHexDraft] = useState<string>(resolvedHex ?? "");

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popoverHeight = popoverRef.current?.offsetHeight ?? POPOVER_HEIGHT;

    let left = rect.left;
    if (left + POPOVER_WIDTH > vw - 12) {
      left = Math.max(12, rect.right - POPOVER_WIDTH);
    }
    let top = rect.bottom + gap;
    if (top + popoverHeight > vh - 12 && rect.top - popoverHeight - gap > 12) {
      top = rect.top - popoverHeight - gap;
    }
    setPosition({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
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
      }
    };
    const handleReposition = () => updatePosition();

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, updatePosition]);

  const toggleOpen = () => {
    if (disabled) return;
    if (!open) {
      const baseHex = resolvedHex ?? "#E5192D";
      setHsv(hexToHsv(baseHex));
      setHexDraft(resolvedHex ?? "");
      setPortalTarget(triggerRef.current?.closest("dialog") ?? document.body);
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  const applyHex = (nextHex: string) => {
    const upper = nextHex.toUpperCase();
    setHexDraft(upper);
    onChange(upper);
  };

  const updateFromSpectrumPointer = (clientX: number, clientY: number) => {
    const pad = spectrumRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const s = Math.round(
      Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * 100,
    );
    const v = Math.round(
      Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height)) * 100,
    );
    const next = { h: hsv.h, s, v };
    setHsv(next);
    applyHex(hsvToHex(next.h, next.s, next.v));
  };

  const handleSpectrumPointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromSpectrumPointer(event.clientX, event.clientY);
  };

  const handleSpectrumPointerMove = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    updateFromSpectrumPointer(event.clientX, event.clientY);
  };

  const handleHueChange = (nextHue: number) => {
    const next = { ...hsv, h: nextHue };
    setHsv(next);
    applyHex(hsvToHex(next.h, next.s, next.v));
  };

  const handleHexInputChange = (raw: string) => {
    const cleaned = raw.replace(/[^#0-9a-fA-F]/g, "").slice(0, 7).toUpperCase();
    const withHash = cleaned && !cleaned.startsWith("#") ? `#${cleaned}` : cleaned;
    setHexDraft(withHash);
    const valid = resolveColorHex(withHash);
    if (valid) {
      setHsv(hexToHsv(valid));
      onChange(valid);
    } else if (!withHash) {
      onChange("");
    }
  };

  const activeHex = resolvedHex ?? hsvToHex(hsv.h, hsv.s, hsv.v);
  const pureHueHex = hsvToHex(hsv.h, 100, 100);

  return (
    <div
      ref={triggerRef}
      className={`${className} relative flex items-center gap-2.5 ${
        disabled ? "cursor-not-allowed opacity-60" : ""
      }`}
    >
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        onClick={toggleOpen}
        className={`flex min-w-0 flex-1 items-center gap-2.5 text-left text-sm focus:outline-none ${
          disabled ? "cursor-not-allowed" : "cursor-pointer"
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-transform ${
            hasHex
              ? "border-black/15 dark:border-white/20"
              : "border-dashed border-neutral-300 bg-neutral-100 text-neutral-400 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-500"
          }`}
          style={resolvedHex ? { backgroundColor: resolvedHex } : undefined}
        >
          {!hasHex && <Palette className="h-3 w-3" />}
        </span>

        <span
          className={`min-w-0 flex-1 truncate ${
            trimmed
              ? hasHex
                ? "font-mono uppercase tracking-wide text-neutral-900 dark:text-neutral-100"
                : "text-neutral-900 dark:text-neutral-100"
              : "text-neutral-400 dark:text-neutral-500"
          }`}
        >
          {resolvedHex ?? (trimmed || placeholder)}
        </span>
      </button>

      {trimmed && !disabled ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onChange("");
            setHexDraft("");
          }}
          aria-label="Clear color"
          title="Clear color"
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:hover:bg-neutral-700 dark:hover:text-neutral-200"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : (
        <ChevronDown
          className={`pointer-events-none h-4 w-4 shrink-0 text-neutral-400 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      )}

      {open &&
        portalTarget &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Choose primary color"
            style={{
              position: "fixed",
              top: position.top,
              left: position.left,
              width: POPOVER_WIDTH,
            }}
            className="z-50 rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
          >
            {/* 2D saturation / brightness spectrum pad */}
            <div className="space-y-2.5">
              <div
                ref={spectrumRef}
                role="slider"
                aria-label="Color saturation and brightness"
                aria-valuetext={activeHex}
                tabIndex={0}
                onPointerDown={handleSpectrumPointerDown}
                onPointerMove={handleSpectrumPointerMove}
                style={{
                  backgroundColor: pureHueHex,
                  backgroundImage:
                    "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
                }}
                className="relative h-28 w-full cursor-crosshair touch-none overflow-hidden rounded-xl border border-black/10 dark:border-white/10"
              >
                <span
                  aria-hidden="true"
                  style={{
                    left: `${hsv.s}%`,
                    top: `${100 - hsv.v}%`,
                    backgroundColor: activeHex,
                  }}
                  className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                />
              </div>

              {/* Hue spectrum slider */}
              <input
                type="range"
                min={0}
                max={359}
                value={hsv.h}
                aria-label="Color hue"
                onChange={(event) => handleHueChange(Number(event.target.value))}
                style={{
                  background:
                    "linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)",
                }}
                className="h-2.5 w-full cursor-pointer appearance-none rounded-full outline-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-neutral-900 [&::-webkit-slider-thumb]:shadow"
              />

              {/* Live preview + Hex input */}
              <div className="flex items-center gap-2 pt-0.5">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: resolvedHex ?? "transparent" }}
                  className={`h-8 w-8 shrink-0 rounded-lg border ${
                    hasHex
                      ? "border-black/15 dark:border-white/20"
                      : "border-dashed border-neutral-300 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800"
                  }`}
                />
                <input
                  type="text"
                  value={hexDraft}
                  onChange={(event) => handleHexInputChange(event.target.value)}
                  placeholder="#E5192D"
                  aria-label="Hex color code"
                  maxLength={7}
                  spellCheck={false}
                  autoComplete="off"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 font-mono text-xs uppercase text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                />
              </div>
            </div>

            {/* Footer actions */}
            <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
              <button
                type="button"
                disabled={!trimmed}
                onClick={() => {
                  onChange("");
                  setHexDraft("");
                }}
                className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-lg bg-[#E5192D] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
              >
                Done
              </button>
            </div>
          </div>,
          portalTarget,
        )}
    </div>
  );
}

const HEX_TO_COLOR_NAME: Record<string, string> = {
  "#111111": "Black",
  "#FFFFFF": "White",
  "#6B7280": "Gray",
  "#C0C0C0": "Silver",
  "#374151": "Charcoal",
  "#DC2626": "Red",
  "#DC143C": "Crimson",
  "#800000": "Maroon",
  "#800020": "Burgundy",
  "#F43F5E": "Rose",
  "#EC4899": "Pink",
  "#F97316": "Orange",
  "#F59E0B": "Amber",
  "#D4AF37": "Gold",
  "#EAB308": "Yellow",
  "#D6C7B2": "Beige",
  "#FFFDD0": "Cream",
  "#D2B48C": "Tan",
  "#C3B091": "Khaki",
  "#78350F": "Brown",
  "#16A34A": "Green",
  "#65A30D": "Olive",
  "#10B981": "Emerald",
  "#6EE7B7": "Mint",
  "#0D9488": "Teal",
  "#06B6D4": "Cyan",
  "#0EA5E9": "Sky Blue",
  "#38BDF8": "Light Blue",
  "#2563EB": "Blue",
  "#1D4ED8": "Royal Blue",
  "#1E3A5F": "Navy Blue",
  "#4F46E5": "Indigo",
  "#9333EA": "Purple",
  "#7C3AED": "Violet",
  "#A78BFA": "Lavender",
  "#D946EF": "Magenta",
};

function formatColorLabel(raw: string, resolvedHex: string): string {
  const isHex = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(raw);
  if (!isHex) {
    return raw
      .split(/\s+/)
      .map((word) => (word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : ""))
      .join(" ");
  }
  return HEX_TO_COLOR_NAME[resolvedHex] ?? resolvedHex;
}

/** Renders a color swatch + human-readable label (or hex fallback) for color values. */
export function ColorValue({
  value,
  fallback = "Not provided",
}: {
  value?: string | null;
  fallback?: string;
}) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return <>{fallback}</>;
  const resolvedHex = resolveColorHex(trimmed);
  if (!resolvedHex) {
    return <span>{trimmed}</span>;
  }
  const label = formatColorLabel(trimmed, resolvedHex);
  const isHexLabel = label.startsWith("#");
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      <span
        aria-hidden="true"
        style={{ backgroundColor: resolvedHex }}
        className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/20"
      />
      <span className={isHexLabel ? "font-mono uppercase" : undefined}>
        {label}
      </span>
    </span>
  );
}
