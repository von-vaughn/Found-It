import { useRef } from "react";
import { Pipette, X } from "lucide-react";

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function isHexColor(value?: string | null): boolean {
  return Boolean(value && HEX_COLOR_RE.test(value.trim()));
}

function toPickerHex(value: string): string {
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return "#000000";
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
  const hasHex = isHexColor(trimmed);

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
        style={hasHex ? { backgroundColor: trimmed } : undefined}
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
        {trimmed ? (hasHex ? trimmed.toUpperCase() : trimmed) : placeholder}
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

/** Renders a color swatch + hex label for hex values, or plain text for legacy names. */
export function ColorValue({
  value,
  fallback = "Not provided",
}: {
  value?: string | null;
  fallback?: string;
}) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return <>{fallback}</>;
  if (!isHexColor(trimmed)) {
    return <span className="capitalize">{trimmed}</span>;
  }
  const upper = trimmed.toUpperCase();
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      <span
        aria-hidden="true"
        style={{ backgroundColor: upper }}
        className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/20"
      />
      <span className="font-mono uppercase">{upper}</span>
    </span>
  );
}
