import React, { useEffect, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import toast from "react-hot-toast";
import { ColorPickerField } from "@/components/ColorPickerField";
import { DatePickerField } from "@/components/DatePickerField";
import { TimePickerField } from "@/components/TimePickerField";
import { SelectDropdown } from "@/components/SelectDropdown";
import { ITEM_BUILDINGS } from "@/data/itemBuildings";
import { useBuildings } from "@/hooks/useBuildings";
import { uploadImages } from "@/services/itemService";
import {
  getMaxTimeForDate,
  isChronologicallyAfter,
  isDateTimeInFuture,
  localTodayDate,
} from "@/lib/date";
import type { NewClaimRequest } from "@/types/claim";
import { hasClaimModalInput } from "./requestModalDirty";

interface OwnershipClaimFormProps {
  itemId: string;
  itemTitle: string;
  itemColor?: string;
  foundItemDate?: string;
  foundItemTime?: string;
  claimant: string;
  onSubmitClaim: (claim: NewClaimRequest) => Promise<void> | void;
  onSubmitted: () => void;
  onCancel: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}

const labelClass =
  "mb-1.5 block text-[11px] font-bold capitalize text-neutral-500 dark:text-neutral-400";

const inputClass =
  "h-11 w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-100 px-3.5 text-sm transition-colors focus:border-neutral-400 focus:bg-white dark:focus:bg-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-200 dark:focus-visible:ring-neutral-700";

const MAX_EVIDENCE_IMAGES = 4;

export const OwnershipClaimForm: React.FC<OwnershipClaimFormProps> = ({
  itemId,
  itemTitle,
  itemColor,
  foundItemDate = "",
  foundItemTime = "",
  claimant,
  onSubmitClaim,
  onSubmitted,
  onCancel,
  onDirtyChange,
  onSubmittingChange,
}) => {
  const { data: buildings } = useBuildings();
  const buildingOptions = buildings?.map((entry) => entry.name) ?? ITEM_BUILDINGS;
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [importantDetails, setImportantDetails] = useState("");
  const [claimTitle, setClaimTitle] = useState(itemTitle ?? "");
  const [color, setColor] = useState(itemColor ?? "");
  const [building, setBuilding] = useState("");
  const [dateLost, setDateLost] = useState("");
  const [timeLost, setTimeLost] = useState("");
  const [locationLost, setLocationLost] = useState("");
  const [evidenceFiles, setEvidenceFiles] = useState<
    { file: File; preview: string; uploadedUrl?: string }[]
  >([]);
  const [step, setStep] = useState<"evidence" | "details">("evidence");
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<
    Partial<
      Record<
        | "claim-title"
        | "claim-date-lost"
        | "claim-time-lost"
        | "claim-location-lost"
        | "claim-important-details",
        string
      >
    >
  >({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const evidenceUrlsRef = useRef<string[]>([]);

  const isRequiredFieldsFilled = Boolean(
    claimTitle.trim() &&
      dateLost &&
      timeLost &&
      locationLost.trim() &&
      importantDetails.trim(),
  );

  const hasInput = hasClaimModalInput({
    initialTitle: itemTitle,
    initialColor: itemColor,
    claimTitle,
    color,
    building,
    dateLost,
    timeLost,
    locationLost,
    additionalInfo,
    importantDetails,
    evidenceCount: evidenceFiles.length,
  });

  useEffect(() => {
    onDirtyChange?.(hasInput);
  }, [hasInput, onDirtyChange]);

  useEffect(() => {
    onSubmittingChange?.(isSubmitting);
  }, [isSubmitting, onSubmittingChange]);

  const clearFieldError = (
    fieldId:
      | "claim-title"
      | "claim-date-lost"
      | "claim-time-lost"
      | "claim-location-lost"
      | "claim-important-details",
  ) => {
    setFieldErrors((current) => {
      if (!current[fieldId]) return current;
      const next = { ...current };
      delete next[fieldId];
      return next;
    });
  };

  useEffect(
    () => () => {
      evidenceUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    if (selectedFiles.length === 0) return;

    const remainingSlots = MAX_EVIDENCE_IMAGES - evidenceFiles.length;
    const imageFiles = selectedFiles.filter((file) =>
      file.type.startsWith("image/"),
    );
    const filesToAdd = imageFiles.slice(0, remainingSlots);

    if (filesToAdd.length > 0) {
      const newPreviews = filesToAdd.map((file) =>
        URL.createObjectURL(file),
      );
      evidenceUrlsRef.current.push(...newPreviews);
      setEvidenceFiles((current) => [
        ...current,
        ...filesToAdd.map((file, index) => ({
          file,
          preview: newPreviews[index],
        })),
      ]);
    }

    if (imageFiles.length !== selectedFiles.length) {
      setFormError("Only image files can be used as picture evidence.");
    } else if (filesToAdd.length < imageFiles.length) {
      setFormError(`You can upload up to ${MAX_EVIDENCE_IMAGES} pictures.`);
    } else {
      setFormError("");
    }
    event.target.value = "";
  };

  const handleRemoveEvidence = (previewToRemove: string) => {
    URL.revokeObjectURL(previewToRemove);
    evidenceUrlsRef.current = evidenceUrlsRef.current.filter(
      (url) => url !== previewToRemove,
    );
    setEvidenceFiles((current) =>
      current.filter(({ preview }) => preview !== previewToRemove),
    );
    setFormError("");
  };

  const handleNextStep = (event?: React.MouseEvent<HTMLButtonElement>) => {
    event?.preventDefault();
    setFieldErrors({});
    setFormError("");
    setStep("details");
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || isSubmittingRef.current) return;
    if (step === "evidence") {
      handleNextStep();
      return;
    }
    const nextErrors: typeof fieldErrors = {};
    if (!claimTitle.trim()) {
      nextErrors["claim-title"] = "Enter what the item is.";
    }
    if (!dateLost) {
      nextErrors["claim-date-lost"] = "Choose the date you lost it.";
    } else if (dateLost > localTodayDate()) {
      nextErrors["claim-date-lost"] = "Date lost cannot be in the future.";
    } else if (foundItemDate && dateLost > foundItemDate) {
      nextErrors["claim-date-lost"] =
        "Date lost cannot be after when the item was found.";
    }
    if (!timeLost) {
      nextErrors["claim-time-lost"] = "Choose the approximate time.";
    } else if (dateLost && isDateTimeInFuture(dateLost, timeLost)) {
      nextErrors["claim-time-lost"] = "Time lost cannot be in the future.";
    } else if (
      dateLost &&
      foundItemDate &&
      isChronologicallyAfter(dateLost, timeLost, foundItemDate, foundItemTime)
    ) {
      nextErrors["claim-time-lost"] =
        "Date and time lost cannot be after when the item was found.";
    }
    if (!locationLost.trim()) {
      nextErrors["claim-location-lost"] = "Enter where you lost the item.";
    }
    if (!importantDetails.trim()) {
      nextErrors["claim-important-details"] =
        "Add a detail only the owner would know.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError("");
      const firstId = Object.keys(nextErrors)[0];
      document.getElementById(firstId)?.focus();
      return;
    }

    setFieldErrors({});
    setFormError("");
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const pendingIndices: number[] = [];
      const filesToUpload: File[] = [];
      evidenceFiles.forEach((entry, index) => {
        if (!entry.uploadedUrl) {
          pendingIndices.push(index);
          filesToUpload.push(entry.file);
        }
      });

      let updatedEntries = evidenceFiles;
      if (filesToUpload.length > 0) {
        const uploadedUrls = await uploadImages(filesToUpload);
        const urlByIndex = new Map<number, string>();
        pendingIndices.forEach((entryIndex, i) => {
          urlByIndex.set(entryIndex, uploadedUrls[i]);
        });
        updatedEntries = evidenceFiles.map((entry, index) =>
          urlByIndex.has(index)
            ? { ...entry, uploadedUrl: urlByIndex.get(index) }
            : entry,
        );
        setEvidenceFiles(updatedEntries);
      }

      const evidence = updatedEntries
        .map((entry) => entry.uploadedUrl)
        .filter((url): url is string => Boolean(url));
      await onSubmitClaim({
        item: itemTitle,
        itemId,
        claimant,
        dateLost,
        timeLost,
        location: locationLost.trim(),
        details: additionalInfo.trim(),
        importantDetails: importantDetails.trim(),
        evidence,
        claimantTitle: claimTitle.trim(),
        color: color.trim() || undefined,
        building: building.trim() || undefined,
      });
      toast.success("Claim request submitted for OSA staff review.");
      onSubmitted();
    } catch (error) {
      const data = (
        error as {
          response?: {
            data?: {
              message?: string;
              errors?: Array<{ message?: string }>;
            };
          };
        }
      )?.response?.data;
      const message = data?.errors?.[0]?.message ?? data?.message;
      console.error("Failed to submit claim request.", error);
      setFormError(
        message ?? "We couldn't submit your claim. Please try again.",
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <hr className="mt-4 border-t border-neutral-200 dark:border-neutral-800" />

      <form onSubmit={handleSubmit} noValidate className="mt-5">
        {step === "evidence" ? (
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <label htmlFor="claim-evidence" className={labelClass}>
                Picture evidence
              </label>
            </div>
            <input
              ref={fileInputRef}
              id="claim-evidence"
              name="evidence"
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="sr-only"
              tabIndex={-1}
            />
            <div className="rounded-xl border border-dashed border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {evidenceFiles.map(({ preview }, index) => (
                  <div
                    key={preview}
                    className="relative aspect-square overflow-hidden rounded-lg bg-white dark:bg-neutral-900"
                  >
                    <img
                      src={preview}
                      alt={`Picture evidence ${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveEvidence(preview)}
                      aria-label={`Remove picture ${index + 1}`}
                      className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 dark:bg-neutral-900/95 text-neutral-600 dark:text-neutral-400 shadow-sm transition-colors hover:bg-white dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                {evidenceFiles.length < MAX_EVIDENCE_IMAGES && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 px-2 text-center transition-colors hover:border-neutral-400 dark:hover:border-neutral-500 hover:bg-white dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-400"
                  >
                    <ImagePlus
                      className="h-5 w-5 text-neutral-400 dark:text-neutral-500"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      Add photo
                    </span>
                  </button>
                )}
              </div>
              <p className="mt-3 text-center text-[11px] text-neutral-500 dark:text-neutral-400">
                {evidenceFiles.length} of {MAX_EVIDENCE_IMAGES}
              </p>
            </div>
          </div>
        ) : (
          <div className="min-w-0 space-y-4">
        <div>
          <label htmlFor="claim-title" className={labelClass}>
            What is it? <span className="text-[#E5192D]" aria-hidden="true">*</span>
          </label>
          <input
            id="claim-title"
            name="claimTitle"
            type="text"
            required
            maxLength={100}
            value={claimTitle}
            onChange={(event) => {
              setClaimTitle(event.target.value);
              clearFieldError("claim-title");
            }}
            placeholder="Black backpack, iPhone 13…"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(fieldErrors["claim-title"])}
            aria-describedby={
              fieldErrors["claim-title"] ? "claim-title-error" : undefined
            }
            className={inputClass}
          />
          {fieldErrors["claim-title"] && (
            <p
              id="claim-title-error"
              role="alert"
              className="mt-1.5 text-xs font-medium text-[#E5192D] dark:text-red-400"
            >
              {fieldErrors["claim-title"]}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="claim-color" className={labelClass}>
              Primary color
            </label>
            <ColorPickerField
              id="claim-color"
              value={color}
              onChange={setColor}
              disabled={isSubmitting}
              className={inputClass}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="claim-date-lost" className={labelClass}>
              Date lost <span className="text-[#E5192D]" aria-hidden="true">*</span>
            </label>
            <DatePickerField
              id="claim-date-lost"
              name="dateLost"
              max={
                foundItemDate && foundItemDate < localTodayDate()
                  ? foundItemDate
                  : localTodayDate()
              }
              value={dateLost}
              disabled={isSubmitting}
              onChange={(nextDate) => {
                setDateLost(nextDate);
                clearFieldError("claim-date-lost");
                clearFieldError("claim-time-lost");
              }}
              aria-invalid={Boolean(fieldErrors["claim-date-lost"])}
              aria-describedby={
                fieldErrors["claim-date-lost"]
                  ? "claim-date-lost-error"
                  : undefined
              }
              className={inputClass}
            />
            {fieldErrors["claim-date-lost"] && (
              <p
                id="claim-date-lost-error"
                role="alert"
                className="mt-1.5 text-xs font-medium text-[#E5192D] dark:text-red-400"
              >
                {fieldErrors["claim-date-lost"]}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="claim-time-lost" className={labelClass}>
              Approximate time lost <span className="text-[#E5192D]" aria-hidden="true">*</span>
            </label>
            <TimePickerField
              id="claim-time-lost"
              name="timeLost"
              value={timeLost}
              maxTime={getMaxTimeForDate(dateLost, foundItemDate, foundItemTime)}
              disabled={isSubmitting}
              onChange={(nextTime) => {
                setTimeLost(nextTime);
                clearFieldError("claim-time-lost");
              }}
              aria-invalid={Boolean(fieldErrors["claim-time-lost"])}
              aria-describedby={
                fieldErrors["claim-time-lost"]
                  ? "claim-time-lost-error"
                  : undefined
              }
              className={inputClass}
            />
            {fieldErrors["claim-time-lost"] && (
              <p
                id="claim-time-lost-error"
                role="alert"
                className="mt-1.5 text-xs font-medium text-[#E5192D] dark:text-red-400"
              >
                {fieldErrors["claim-time-lost"]}
              </p>
            )}
          </div>
          <div className="min-w-0">
            <label htmlFor="claim-location-lost" className={labelClass}>
              Location lost <span className="text-[#E5192D]" aria-hidden="true">*</span>
            </label>
            <input
              id="claim-location-lost"
              name="locationLost"
              type="text"
              required
              maxLength={500}
              value={locationLost}
              onChange={(event) => {
                setLocationLost(event.target.value);
                clearFieldError("claim-location-lost");
              }}
              placeholder="Where do you think you lost it?"
              autoComplete="off"
              aria-invalid={Boolean(fieldErrors["claim-location-lost"])}
              aria-describedby={
                fieldErrors["claim-location-lost"]
                  ? "claim-location-lost-error"
                  : undefined
              }
              className={inputClass}
            />
            {fieldErrors["claim-location-lost"] && (
              <p
                id="claim-location-lost-error"
                role="alert"
                className="mt-1.5 text-xs font-medium text-[#E5192D] dark:text-red-400"
              >
                {fieldErrors["claim-location-lost"]}
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="claim-building" className={labelClass}>
            Building
          </label>
          <SelectDropdown
            id="claim-building"
            value={building}
            onChange={setBuilding}
            options={buildingOptions.map((buildingOption) => ({
              value: buildingOption,
              label: buildingOption,
            }))}
            placeholder="Select a building"
            allowEmpty
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="claim-additional-info" className={labelClass}>
            Description
          </label>
          <textarea
            id="claim-additional-info"
            name="additionalInfo"
            rows={3}
            maxLength={2000}
            value={additionalInfo}
            onChange={(event) => setAdditionalInfo(event.target.value)}
            placeholder="Describe marks, contents, or other details not shown in the post."
            className="w-full resize-y rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-100 p-3.5 text-sm transition-colors focus:border-neutral-400 focus:bg-white dark:focus:bg-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-200 dark:focus-visible:ring-neutral-700"
          />
        </div>

        <div>
          <label htmlFor="claim-important-details" className={labelClass}>
            Important details <span className="text-[#E5192D]" aria-hidden="true">*</span>
          </label>
          <textarea
            id="claim-important-details"
            name="importantDetails"
            required
            rows={3}
            maxLength={2000}
            value={importantDetails}
            onChange={(event) => {
              setImportantDetails(event.target.value);
              clearFieldError("claim-important-details");
            }}
            placeholder="Enter the unique mark only the owner would know…"
            aria-invalid={Boolean(fieldErrors["claim-important-details"])}
            aria-describedby={
              fieldErrors["claim-important-details"]
                ? "claim-important-details-error"
                : undefined
            }
            className="w-full resize-y rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-100 p-3.5 text-sm transition-colors focus:border-neutral-400 focus:bg-white dark:focus:bg-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-200 dark:focus-visible:ring-neutral-700"
          />
          {fieldErrors["claim-important-details"] && (
            <p
              id="claim-important-details-error"
              role="alert"
              className="mt-1.5 text-xs font-medium text-[#E5192D] dark:text-red-400"
            >
              {fieldErrors["claim-important-details"]}
            </p>
          )}
          <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
            Used only to verify ownership.
          </p>
        </div>
        </div>
        )}

        {formError && (
          <p role="alert" className="mt-4 text-sm font-medium text-red-700 dark:text-red-400">
            {formError}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-end">
          {step === "evidence" ? (
            <>
              <button
                type="button"
                onClick={onCancel}
                disabled={isSubmitting}
                className="h-11 rounded-xl border border-neutral-200 dark:border-neutral-800 px-5 text-sm font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2"
              >
                Cancel
              </button>
              <button
                key="next-step"
                type="button"
                onClick={handleNextStep}
                className="h-11 rounded-xl bg-[#E5192D] px-5 text-sm font-bold text-white transition-colors hover:bg-[#c91424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
              >
                Next
              </button>
            </>
          ) : (
            <>
              <button
                key="back-step"
                type="button"
                onClick={() => {
                  setFieldErrors({});
                  setFormError("");
                  setStep("evidence");
                }}
                disabled={isSubmitting}
                className="h-11 rounded-xl border border-neutral-200 dark:border-neutral-800 px-5 text-sm font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2"
              >
                Back
              </button>
              <button
                key="submit-claim"
                type="submit"
                disabled={isSubmitting || !isRequiredFieldsFilled}
                className={`h-11 rounded-xl bg-[#E5192D] px-5 text-sm font-bold text-white transition-colors hover:bg-[#c91424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:opacity-50 ${
                  isSubmitting
                    ? "disabled:cursor-wait"
                    : "disabled:cursor-not-allowed"
                }`}
              >
                {isSubmitting ? "Submitting..." : "Submit Claim"}
              </button>
            </>
          )}
        </div>
      </form>
    </>
  );
};
