import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, Package } from "lucide-react";
import { ITEM_CATEGORIES } from "@/data/itemCategories";
import { formatCategoryLabel } from "@/hooks/useCategories";
import type { Item } from "@/data/mockItems";
import { NoItemImage } from "@/components/NoItemImage";
import { useAuth } from "@/context/useAuth";
import { useDeleteItem } from "@/hooks/useItems";
import { ReportPostDialog } from "@/components/school_user/ReportPostDialog";
import toast from "react-hot-toast";

interface ItemCardProps {
  item: Item;
  onItemClick?: (item: Item) => void;
  showActionLabel?: boolean;
  actionLabelOverride?: string;
  showResponseIndicator?: boolean;
}

export const ItemCard: React.FC<ItemCardProps> = ({
  item,
  onItemClick,
  showActionLabel = true,
  actionLabelOverride,
  showResponseIndicator = false,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [flagDialogOpen, setFlagDialogOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const deleteMutation = useDeleteItem();
  const isOwnPost = Boolean(item.reporterId && item.reporterId === user?.id);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleOpenFlagDialog = () => {
    setMenuOpen(false);
    if (!user) {
      toast.error("Please sign in to report a post.");
      return;
    }
    if (item.hasReported) {
      toast.error("You have already reported this post.");
      return;
    }
    setFlagDialogOpen(true);
  };

  const handleDelete = () => {
    setMenuOpen(false);
    setDeleteConfirmOpen(true);
  };

  const confirmDelete = () => {
    if (deleteMutation.isPending) return;
    setDeleteConfirmOpen(false);
    deleteMutation.mutate(item.id, {
      onSuccess: () => toast.success("Your report was deleted."),
      onError: (err) => {
        console.error("Failed to delete item:", err);
        toast.error("Failed to delete item.");
      },
    });
  };

  const isLost = item.type === "lost";
  const category = ITEM_CATEGORIES.find(({ id }) => id === item.category);
  const CategoryIcon = category?.icon ?? Package;

  const responseCount = item.returnResponseCount ?? 0;
  const responseBadge =
    showResponseIndicator && isLost && (item.isReturned || item.hasApprovedReturn || responseCount > 0) ? (
      item.isReturned ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          Claimed
        </span>
      ) : item.hasApprovedReturn ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          Pickup ready
        </span>
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#E5192D]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#E5192D] dark:bg-[#E5192D]/20 dark:text-red-300">
          <span className="h-1.5 w-1.5 rounded-full bg-[#E5192D]" aria-hidden="true" />
          {responseCount} {responseCount === 1 ? "response" : "responses"}
        </span>
      )
    ) : null;

  const footerRow = (
    <div className="pt-3 mt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
        <CategoryIcon className="h-3.5 w-3.5 shrink-0 text-neutral-400 dark:text-neutral-500" aria-hidden="true" />
        <span className="truncate">{formatCategoryLabel(item.category, item.customCategory)}</span>
      </div>

      {responseBadge ??
        (!isOwnPost && showActionLabel && (
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            {actionLabelOverride ?? (isLost ? "I Found This" : "This Is Mine")}
          </span>
        ))}
    </div>
  );

  const menuDropdown = menuOpen && (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute right-0 mt-1 w-36 bg-white dark:bg-neutral-900 rounded-xl shadow-lg border border-neutral-100 dark:border-neutral-800 py-1.5 z-20 text-xs font-medium text-neutral-700 dark:text-neutral-300 animate-in fade-in zoom-in-95 duration-100"
    >
      <button
        onClick={() => {
          setMenuOpen(false);
          onItemClick?.(item);
        }}
        className="w-full px-3 py-1.5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
      >
        View Details
      </button>
      {isOwnPost ? (
        <button
          onClick={handleDelete}
          className="w-full px-3 py-1.5 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
        >
          Delete Post
        </button>
      ) : item.hasReported ? (
        <button
          type="button"
          disabled
          className="w-full px-3 py-1.5 text-left text-neutral-400 dark:text-neutral-500 cursor-not-allowed"
        >
          Post Reported
        </button>
      ) : (
        <button
          onClick={handleOpenFlagDialog}
          className="w-full px-3 py-1.5 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
        >
          Report Post
        </button>
      )}
    </div>
  );

  const headerRow = (
    <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="min-w-0">
          <div className="text-lg font-bold text-neutral-900 dark:text-neutral-100 truncate hover:text-[#E5192D] transition-colors leading-tight">
            {item.title}
          </div>
          <div className="text-[11px] text-neutral-400 dark:text-neutral-500 font-normal truncate mt-0.5">
            {isLost ? "Lost" : "Found"} • {item.timeAgo}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      onClick={() => onItemClick && onItemClick(item)}
      className="bg-white dark:bg-neutral-900 rounded-lg overflow-hidden transition-colors duration-200 flex flex-col group cursor-pointer relative"
    >
      {/* Media block on top — full-bleed for both photos and the placeholder */}
      <div className="relative aspect-[4/3] bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
        {item.image ? (
          <>
            <img
              src={item.image}
              alt={item.title}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-60" />
          </>
        ) : (
          <NoItemImage
            className="h-full w-full rounded-none border-0 bg-neutral-200/70 dark:bg-neutral-800"
          />
        )}

      </div>

      {/* More Menu — top right of the media */}
      <div ref={menuRef} className="absolute top-3 right-3 z-10">
        <button
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen(!menuOpen);
          }}
          className={`p-1.5 rounded-full transition-colors cursor-pointer ${
            item.image
              ? "text-white hover:text-white/80 drop-shadow-md"
              : "text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-300"
          }`}
          aria-label="More options"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>

        {menuDropdown}
      </div>

      {/* Item title + Lost/Found + time below media */}
      {headerRow}

      {/* Text content below title */}
      <div className="px-4 pb-4 flex-1 flex flex-col justify-between">
        <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed break-words line-clamp-2">
          {item.description}
        </p>

        {footerRow}
      </div>

      {deleteConfirmOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-black/40"
            onClick={(event) => event.stopPropagation()}
            onMouseDown={(event) => {
              event.stopPropagation();
              if (event.target === event.currentTarget) {
                setDeleteConfirmOpen(false);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-report-title"
              aria-describedby="delete-report-description"
              className="relative w-full max-w-sm bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-neutral-100 dark:border-neutral-800 p-6"
            >
              <h2
                id="delete-report-title"
                className="text-base font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100"
              >
                Delete this report?
              </h2>
              <p
                id="delete-report-description"
                className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 break-words"
              >
                Are you sure you want to delete &ldquo;{item.title}&rdquo;? This
                action cannot be undone.
              </p>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(false)}
                  className="h-10 px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDelete}
                  disabled={deleteMutation.isPending}
                  className="h-10 px-4 rounded-xl bg-[#E5192D] text-white text-xs font-bold transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {deleteMutation.isPending ? "Deleting…" : "Confirm"}
                </button>
              </div>
            </section>
          </div>,
          document.body,
        )}
      <ReportPostDialog
        itemId={item.id}
        itemTitle={item.title}
        open={flagDialogOpen}
        onClose={() => setFlagDialogOpen(false)}
      />
    </div>
  );
};
