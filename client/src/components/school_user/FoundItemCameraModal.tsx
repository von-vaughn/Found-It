import React, { useEffect, useState } from "react";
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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-neutral-950/70 p-4">
      <button
        type="button"
        aria-label="Close found item flow"
        onClick={onClose}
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
          onExit={onClose}
          step={step}
          onStepChange={setStep}
          lostItemId={lostItemId}
          lostItemTitle={lostItemTitle}
          lostItemColor={lostItemColor}
          lostItemDate={lostItemDate}
          lostItemTime={lostItemTime}
        />
      </div>
    </div>
  );
};
