import { Eye } from "lucide-react";

export function LockedValue({
  value,
  fallback = "None",
  unlocked,
  onUnlock,
}: {
  value?: string | null;
  fallback?: string;
  unlocked: boolean;
  onUnlock: () => void;
}) {
  if (unlocked) {
    return <>{value?.trim() || fallback}</>;
  }
  return (
    <button
      type="button"
      onClick={onUnlock}
      title="Click to view important details (recorded in audit logs)"
      className="inline-flex cursor-pointer items-center gap-1.5 rounded text-neutral-500 transition-colors hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-400 dark:hover:text-neutral-100"
    >
      <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span aria-hidden="true" className="tracking-widest">
        ••••••
      </span>
      <span className="text-[11px] font-semibold underline underline-offset-2">
        View
      </span>
      <span className="sr-only">Hidden — click to view important details</span>
    </button>
  );
}
