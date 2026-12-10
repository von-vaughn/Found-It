import React, { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { NewClaimRequest } from "@/types/claim";
import { DiscardConfirmDialog } from "./DiscardConfirmDialog";
import { OwnershipClaimForm } from "./OwnershipClaimForm";

interface OwnershipClaimModalProps {
  itemId: string;
  itemTitle: string;
  itemColor?: string;
  foundItemDate?: string;
  foundItemTime?: string;
  claimant: string;
  onClose: () => void;
  onSubmitClaim: (claim: NewClaimRequest) => void;
}

export const OwnershipClaimModal: React.FC<OwnershipClaimModalProps> = ({
  itemId,
  itemTitle,
  itemColor,
  foundItemDate,
  foundItemTime,
  claimant,
  onClose,
  onSubmitClaim,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [hasInput, setHasInput] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const handleRequestClose = useCallback(() => {
    if (isSubmitting) return;
    if (hasInput) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [hasInput, isSubmitting, onClose]);

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButtonRef.current?.focus();

    return () => {
      previouslyFocused?.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isSubmitting) return;
      if (confirmDiscardOpen) {
        setConfirmDiscardOpen(false);
      } else {
        handleRequestClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmDiscardOpen, handleRequestClose, isSubmitting]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-3 sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleRequestClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="ownership-claim-title"
        className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-xl overflow-y-auto rounded-2xl border border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-xl sm:max-h-[calc(100dvh-2.5rem)] sm:p-7"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="ownership-claim-title"
              className="text-lg font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100"
            >
              Submit Claim Request
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            disabled={isSubmitting}
            onClick={handleRequestClose}
            aria-label="Close ownership claim form"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-400 dark:text-neutral-500 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <OwnershipClaimForm
          itemId={itemId}
          itemTitle={itemTitle}
          itemColor={itemColor}
          foundItemDate={foundItemDate}
          foundItemTime={foundItemTime}
          claimant={claimant}
          onSubmitClaim={onSubmitClaim}
          onSubmitted={onClose}
          onCancel={handleRequestClose}
          onDirtyChange={setHasInput}
          onSubmittingChange={setIsSubmitting}
        />
      </section>

      <DiscardConfirmDialog
        open={confirmDiscardOpen}
        title="Discard claim request?"
        description="You have unsaved details in this claim request. If you close now, what you entered will be lost."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onClose();
        }}
      />
    </div>
  );
};
