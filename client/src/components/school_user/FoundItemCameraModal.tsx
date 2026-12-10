import React, { useCallback, useEffect, useState } from "react";
import { DiscardConfirmDialog } from "./DiscardConfirmDialog";
import { FoundReportFlow, type FoundFlowStep } from "./FoundReportFlow";

interface FoundItemCameraModalProps {
  lostItemId: string;
  lostItemTitle: string;
  lostItemColor?: string;
  lostItemDate?: string;
  lostItemTime?: string;
  onClose: () => void;
}

export const FoundItemCameraModal: React.FC<FoundItemCameraModalProps> = ({
  lostItemId,
  lostItemTitle,
  lostItemColor,
  lostItemDate,
  lostItemTime,
  onClose,
}) => {
  const [step, setStep] = useState<FoundFlowStep>("camera");
  const [hasInput, setHasInput] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const handleRequestClose = useCallback(() => {
    if (isSubmitting) return;
    if (step !== "confirmation" && hasInput) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [hasInput, isSubmitting, onClose, step]);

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
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-neutral-950/70 p-4">
      <button
        type="button"
        aria-label="Close found item flow"
        onClick={handleRequestClose}
        className="fixed inset-0 cursor-default"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Report found item"
        className={`relative z-10 my-6 w-full ${
          step === "camera"
            ? "max-w-xl"
            : step === "confirmation"
              ? "max-w-md"
              : "max-w-xl"
        }`}
      >
        <FoundReportFlow
          active
          onExit={handleRequestClose}
          step={step}
          onStepChange={setStep}
          lostItemId={lostItemId}
          lostItemTitle={lostItemTitle}
          lostItemColor={lostItemColor}
          lostItemDate={lostItemDate}
          lostItemTime={lostItemTime}
          onDirtyChange={setHasInput}
          onSubmittingChange={setIsSubmitting}
        />
      </div>

      <DiscardConfirmDialog
        open={confirmDiscardOpen}
        title="Discard found report?"
        description="You have unsaved photos or details in this found report. If you close now, what you entered will be lost."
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
