import { useRef } from "react";
import { Pipette, X } from "lucide-react";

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

function toPickerHex(value: string): string {
  const resolved = resolveColorHex(value);
  return resolved ? resolved.toLowerCase() : "#000000";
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

/** Color picker with live swatch preview, hex value display, and native spectrum picker. */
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
  const colorInputRef = useRef<HTMLInputElement>(null);
  const trimmed = value.trim();
  const resolvedHex = resolveColorHex(trimmed);
  const hasHex = Boolean(resolvedHex);

  const openNativePicker = () => {
    if (disabled) return;
    colorInputRef.current?.click();
  };

  return (
    <div
      className={`${className} relative flex items-center gap-2.5 ${
        disabled ? "cursor-not-allowed opacity-60" : ""
      }`}
    >
      <label
        className={`relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border transition-transform ${
          disabled
            ? "cursor-not-allowed"
            : "cursor-pointer hover:scale-105"
        } ${
          hasHex
            ? "border-black/15 dark:border-white/20"
            : "border-dashed border-neutral-300 bg-neutral-100 text-neutral-400 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-500"
        }`}
        style={resolvedHex ? { backgroundColor: resolvedHex } : undefined}
        title="Open color picker"
      >
        {!hasHex && <Pipette className="h-3.5 w-3.5" aria-hidden="true" />}
        <input
          ref={colorInputRef}
          id={id}
          type="color"
          disabled={disabled}
          aria-label="Primary color"
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          value={toPickerHex(trimmed)}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
      </label>

      <button
        type="button"
        disabled={disabled}
        onClick={openNativePicker}
        className={`min-w-0 flex-1 truncate text-left text-sm focus:outline-none ${
          disabled ? "cursor-not-allowed" : "cursor-pointer"
        } ${
          trimmed
            ? hasHex
              ? "font-mono uppercase tracking-wide text-neutral-900 dark:text-neutral-100"
              : "capitalize text-neutral-900 dark:text-neutral-100"
            : "text-neutral-400 dark:text-neutral-500"
        }`}
      >
        {resolvedHex ?? (trimmed || placeholder)}
      </button>

      {trimmed && !disabled && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear color"
          title="Clear color"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Renders a color swatch + hex label for color values. */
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
    return <span className="font-mono uppercase">{trimmed}</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      <span
        aria-hidden="true"
        style={{ backgroundColor: resolvedHex }}
        className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/20"
      />
      <span className="font-mono uppercase">{resolvedHex}</span>
    </span>
  );
}
