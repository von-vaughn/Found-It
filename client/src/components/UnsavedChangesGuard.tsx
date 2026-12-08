import type { Blocker } from "react-router-dom";

export function UnsavedChangesDialog({
  blocker,
  title = "Leave this page?",
  description = "You have unsaved details in this report. If you leave now, what you entered will be lost.",
  cancelLabel = "Stay on page",
  confirmLabel = "Discard & leave",
}: {
  blocker: Blocker;
  title?: string;
  description?: string;
  cancelLabel?: string;
  confirmLabel?: string;
}) {
  if (blocker.state !== "blocked") return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="unsaved-changes-title"
      aria-describedby="unsaved-changes-description"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={() => blocker.reset()}
        className="absolute inset-0 bg-neutral-950/50 backdrop-blur-[2px]"
      />
      <div className="relative w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900">
        <h2
          id="unsaved-changes-title"
          className="text-base font-bold text-neutral-900 dark:text-neutral-100"
        >
          {title}
        </h2>
        <p
          id="unsaved-changes-description"
          className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
        >
          {description}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => blocker.reset()}
            className="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => blocker.proceed()}
            className="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg bg-[#E5192D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
