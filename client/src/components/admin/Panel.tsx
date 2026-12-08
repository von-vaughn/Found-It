import type React from "react";
import { Search } from "lucide-react";

export function PanelSearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={`relative min-w-0 ${className}`}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400 dark:text-neutral-500"
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        autoComplete="off"
        className="h-9 w-full rounded-lg border border-neutral-200 bg-neutral-50/70 pl-9 pr-3 text-xs text-neutral-800 placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-100 dark:placeholder:text-neutral-400"
      />
    </div>
  );
}

export function Panel({
  title,
  ariaLabel,
  titleAdornment,
  action,
  children,
  className = "",
  borderless = false,
  stickyHeader = false,
  titleSize = "default",
  plain = false,
  onMouseEnter,
  onMouseLeave,
  onFocusCapture,
  onBlurCapture,
}: {
  title?: string;
  ariaLabel?: string;
  titleAdornment?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  borderless?: boolean;
  stickyHeader?: boolean;
  titleSize?: "default" | "large";
  plain?: boolean;
  onMouseEnter?: React.MouseEventHandler<HTMLElement>;
  onMouseLeave?: React.MouseEventHandler<HTMLElement>;
  onFocusCapture?: React.FocusEventHandler<HTMLElement>;
  onBlurCapture?: React.FocusEventHandler<HTMLElement>;
}) {
  const hasTitle = Boolean(title || titleAdornment);
  const hasHeader = Boolean(hasTitle || action);

  // Container-free rendering: plain title + content, no card box.
  if (plain) {
    return (
      <section
        aria-label={ariaLabel ?? title}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onFocusCapture={onFocusCapture}
        onBlurCapture={onBlurCapture}
        className={`flex min-w-0 flex-col ${className}`}
      >
        {hasTitle && (
          <div className="flex min-w-0 items-center gap-2">
            {title && (
              <h2 className="truncate text-lg font-bold text-neutral-900 dark:text-neutral-100">
                {title}
              </h2>
            )}
            {titleAdornment}
          </div>
        )}
        {action ? <div className="mt-3 shrink-0">{action}</div> : null}
        <div className="mt-4 flex min-w-0 flex-1 flex-col">{children}</div>
      </section>
    );
  }
  return (
    <section
      aria-label={ariaLabel ?? title}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocusCapture={onFocusCapture}
      onBlurCapture={onBlurCapture}
      className={`min-w-0 rounded-xl bg-white dark:bg-neutral-900 ${borderless ? "" : "border border-neutral-200 dark:border-neutral-800"} ${className}`}
    >
      {hasHeader && (
        <div
          className={`flex min-h-14 flex-wrap items-center ${hasTitle ? "justify-between" : "justify-end"} gap-x-3 gap-y-2 border-b border-neutral-100 px-4 py-2 sm:px-5 dark:border-neutral-800 ${stickyHeader ? "sticky top-0 z-10 bg-white dark:bg-neutral-900" : ""}`}
        >
          {hasTitle && (
            <div className="flex min-w-0 items-center gap-2">
              {title && (
                <h2
                  className={`min-w-0 truncate whitespace-nowrap font-bold text-neutral-900 dark:text-neutral-100 ${
                    titleSize === "large" ? "text-lg" : "text-sm"
                  }`}
                >
                  {title}
                </h2>
              )}
              {titleAdornment}
            </div>
          )}
          {action ? <div className="max-w-full shrink-0">{action}</div> : null}
        </div>
      )}
      {children}
    </section>
  );
}
