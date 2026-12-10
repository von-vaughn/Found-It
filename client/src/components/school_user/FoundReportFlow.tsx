import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  CameraOff,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { ColorPickerField } from "@/components/ColorPickerField";
import { DatePickerField } from "@/components/DatePickerField";
import { TimePickerField } from "@/components/TimePickerField";
import { SelectDropdown } from "@/components/SelectDropdown";
import { ITEM_BUILDINGS } from "@/data/itemBuildings";
import { useBuildings } from "@/hooks/useBuildings";
import { useCreateReturnRequest } from "@/hooks/useReturns";
import { uploadImage } from "@/services/itemService";
import {
  getMaxTimeForDate,
  getMinTimeForDate,
  isChronologicallyAfter,
  isDateTimeInFuture,
  localTodayDate,
} from "@/lib/date";
import { hasReturnModalInput } from "./requestModalDirty";

interface FoundReportFlowProps {
  active: boolean;
  onExit: () => void;
  framed?: boolean;
  step: FoundFlowStep;
  onStepChange: (step: FoundFlowStep) => void;
  lostItemId: string;
  lostItemTitle: string;
  lostItemColor?: string;
  lostItemDate?: string;
  lostItemTime?: string;
  onDirtyChange?: (isDirty: boolean) => void;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}

type CameraState = "starting" | "ready" | "error";
export type FoundFlowStep = "camera" | "details" | "confirmation";

const MAX_FOUND_PHOTOS = 4;

interface CapturedPhotoEntry {
  url: string;
  file: Blob;
  uploadedUrl?: string;
}

const inputClass =
  "w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-100 px-3.5 py-3 text-sm transition-colors focus:border-neutral-400 focus:bg-white dark:focus:bg-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-200 dark:focus-visible:ring-neutral-700";

const labelClass =
  "mb-1.5 block text-[11px] font-bold capitalize text-neutral-500 dark:text-neutral-400";

function useIsMobileView(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    window.matchMedia("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return isMobile;
}

function stopCameraStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

function getCameraErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Camera access was denied. Allow camera access in your browser settings, use a device with a camera, or surrender the item directly at the OSA office.";
    }
    if (error.name === "NotFoundError" || error.name === "OverconstrainedError") {
      return "No camera was found on this device. Use a device with a camera or surrender the item directly at the OSA office.";
    }
    if (error.name === "NotReadableError") {
      return "The camera is already in use by another app. Close it and try again.";
    }
  }
  return "The camera could not be started. Check your camera connection, use another device with a camera, or surrender the item directly at the OSA office.";
}

export const FoundReportFlow: React.FC<FoundReportFlowProps> = ({
  active,
  onExit,
  framed = true,
  step,
  onStepChange,
  lostItemId,
  lostItemTitle,
  lostItemColor,
  lostItemDate = "",
  lostItemTime = "",
  onDirtyChange,
  onSubmittingChange,
}) => {
  const isMobileView = useIsMobileView();
  const { data: buildings } = useBuildings();
  const buildingOptions = buildings?.map((entry) => entry.name) ?? ITEM_BUILDINGS;
  const createReturnRequest = useCreateReturnRequest();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isSubmittingRef = useRef(false);
  const [cameraState, setCameraState] = useState<CameraState>("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhotoEntry[]>(
    [],
  );
  const capturedUrlsRef = useRef<string[]>([]);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [itemTitle, setItemTitle] = useState(lostItemTitle ?? "");
  const [color, setColor] = useState(lostItemColor ?? "");
  const [dateFound, setDateFound] = useState("");
  const [timeFound, setTimeFound] = useState("");
  const [description, setDescription] = useState("");
  const [importantDetails, setImportantDetails] = useState("");
  const [location, setLocation] = useState("");
  const [building, setBuilding] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canCaptureMore = capturedPhotos.length < MAX_FOUND_PHOTOS;

  const hasInput = hasReturnModalInput({
    initialTitle: lostItemTitle,
    initialColor: lostItemColor,
    itemTitle,
    color,
    dateFound,
    timeFound,
    description,
    importantDetails,
    location,
    building,
    photoCount: capturedPhotos.length,
  });

  useEffect(() => {
    onDirtyChange?.(hasInput);
  }, [hasInput, onDirtyChange]);

  useEffect(() => {
    onSubmittingChange?.(isSubmitting);
  }, [isSubmitting, onSubmittingChange]);

  // Live camera preview (desktop only — mobile uses the native camera
  // input instead).
  useEffect(() => {
    if (!active || step !== "camera" || !canCaptureMore || isMobileView) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    const videoElement = videoRef.current;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Camera access is unavailable. Use a secure connection and a browser that supports camera access.",
        );
        setCameraState("error");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        });
        if (cancelled) {
          stopCameraStream(stream);
          return;
        }

        streamRef.current = stream;
        if (!videoElement) {
          throw new Error("Camera preview element is unavailable.");
        }
        videoElement.srcObject = stream;
        await videoElement.play();
        if (!cancelled) setCameraState("ready");
      } catch (error) {
        stopCameraStream(stream);
        if (streamRef.current === stream) streamRef.current = null;
        stream = null;
        if (!cancelled) {
          setCameraError(getCameraErrorMessage(error));
          setCameraState("error");
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      const activeStream = streamRef.current;
      streamRef.current = null;
      stopCameraStream(activeStream);
      if (stream !== activeStream) stopCameraStream(stream);
      if (videoElement) videoElement.srcObject = null;
    };
  }, [active, step, canCaptureMore, isMobileView]);

  useEffect(() => {
    const urls = capturedUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const handleCapture = () => {
    if (capturedPhotos.length >= MAX_FOUND_PHOTOS) return;
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCaptureError("The camera preview is not ready. Try again in a moment.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setCaptureError("Could not capture the photo. Please try again.");
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setCaptureError("Could not capture the photo. Please try again.");
        return;
      }
      const url = URL.createObjectURL(blob);
      capturedUrlsRef.current.push(url);
      setCaptureError(null);
      setCapturedPhotos((prev) =>
        prev.length >= MAX_FOUND_PHOTOS ? prev : [...prev, { url, file: blob }],
      );
    }, "image/jpeg", 0.92);
  };

  const handleNativeFileChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    if (selectedFiles.length === 0) return;
    const remaining = MAX_FOUND_PHOTOS - capturedPhotos.length;
    if (remaining <= 0) {
      event.target.value = "";
      return;
    }
    const imageFiles = selectedFiles.filter((file) =>
      file.type.startsWith("image/"),
    );
    if (imageFiles.length === 0) {
      setCaptureError("Please choose an image file.");
      event.target.value = "";
      return;
    }
    const filesToAdd = imageFiles.slice(0, remaining);
    const entries = filesToAdd.map((file) => {
      const url = URL.createObjectURL(file);
      capturedUrlsRef.current.push(url);
      return { url, file };
    });
    setCaptureError(
      imageFiles.length > remaining
        ? `You can attach up to ${MAX_FOUND_PHOTOS} photos.`
        : null,
    );
    setCapturedPhotos((prev) => [...prev, ...entries]);
    event.target.value = "";
  };

  const handleRemovePhoto = (urlToRemove: string) => {
    URL.revokeObjectURL(urlToRemove);
    capturedUrlsRef.current = capturedUrlsRef.current.filter(
      (url) => url !== urlToRemove,
    );
    setCapturedPhotos((prev) => {
      const next = prev.filter((entry) => entry.url !== urlToRemove);
      if (prev.length === MAX_FOUND_PHOTOS && next.length < MAX_FOUND_PHOTOS) {
        setCameraState("starting");
        setCameraError(null);
      }
      return next;
    });
    setCaptureError(null);
  };

  const handleDetailsSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (isSubmitting || isSubmittingRef.current) return;
    if (
      !itemTitle.trim() ||
      !importantDetails.trim() ||
      !location.trim() ||
      !dateFound ||
      !timeFound
    ) {
      setFormError(
        "Enter a title, important details, location found, date found, and approximate time found to continue.",
      );
      return;
    }
    if (isDateTimeInFuture(dateFound, timeFound)) {
      setFormError("Date and time found cannot be in the future.");
      return;
    }
    if (
      lostItemDate &&
      isChronologicallyAfter(lostItemDate, lostItemTime, dateFound, timeFound)
    ) {
      setFormError(
        "Date and time found cannot be earlier than when the item was reported lost.",
      );
      return;
    }
    setFormError(null);
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const uploadedUrls = await Promise.all(
        capturedPhotos.map((entry, index) =>
          entry.uploadedUrl
            ? Promise.resolve(entry.uploadedUrl)
            : uploadImage(entry.file, `found-item-${index + 1}.jpg`),
        ),
      );
      if (capturedPhotos.some((entry, index) => entry.uploadedUrl !== uploadedUrls[index])) {
        setCapturedPhotos((prev) =>
          prev.map((entry, index) =>
            uploadedUrls[index] && !entry.uploadedUrl
              ? { ...entry, uploadedUrl: uploadedUrls[index] }
              : entry,
          ),
        );
      }
      const evidence = uploadedUrls;
      await createReturnRequest.mutateAsync({
        itemId: lostItemId,
        claimantTitle: itemTitle.trim(),
        color: color.trim() || undefined,
        building: building.trim() || undefined,
        dateLost: dateFound,
        timeLost: timeFound,
        location: location.trim(),
        details: description.trim(),
        importantDetails: importantDetails.trim(),
        evidence,
      });
      toast.success("Found report submitted.");
      onStepChange("confirmation");
    } catch (error) {
      const data = (
        error as {
          response?: {
            data?: { message?: string; errors?: { message?: string }[] };
          };
        }
      )?.response?.data;
      console.error("Failed to submit found report.", error);
      setFormError(
        data?.errors?.[0]?.message ??
          data?.message ??
          "We couldn't submit your found report. Please try again.",
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const canSubmitDetails = Boolean(
    itemTitle.trim() &&
      importantDetails.trim() &&
      location.trim() &&
      dateFound &&
      timeFound,
  );

  const title =
    step === "camera"
      ? "Photograph the found item"
      : step === "details"
        ? "Describe the item found"
        : "What Happens Next?";

  return (
    <section
      aria-labelledby="found-report-title"
      className={
        framed
          ? "w-full overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-2xl"
          : "w-full"
      }
    >
      <header
        className={`flex items-center justify-between gap-4 px-5 sm:px-6 ${
          step === "confirmation"
            ? "pt-5 pb-0"
            : "border-b border-neutral-200 py-4 dark:border-neutral-800"
        }`}
      >
        <div className="min-w-0">
          <h2
            id="found-report-title"
            className="text-base font-bold text-neutral-900 dark:text-neutral-100"
          >
            {title}
          </h2>
          {step === "camera" && (
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Take up to {MAX_FOUND_PHOTOS} photos of the item.
            </p>
          )}
        </div>
        {framed && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onExit}
            aria-label="Close found item flow"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-400 dark:text-neutral-500 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </header>

      {step === "camera" && (
        <div className="space-y-4 p-5 sm:p-6">
          {isMobileView ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleNativeFileChange}
                className="sr-only"
                aria-hidden="true"
                tabIndex={-1}
              />
              {capturedPhotos.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 text-center transition-colors hover:border-neutral-400 hover:bg-neutral-100/60 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 cursor-pointer"
                >
                  <Camera
                    className="h-6 w-6 text-neutral-300"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                    Take a photo
                  </span>
                  <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                    Up to {MAX_FOUND_PHOTOS} photos
                  </span>
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {capturedPhotos.map((entry, index) => (
                    <div
                      key={entry.url}
                      className="relative aspect-[4/3] overflow-hidden rounded-xl border border-neutral-200 bg-neutral-950 dark:border-neutral-800"
                    >
                      <img
                        src={entry.url}
                        alt={`Captured photo ${index + 1} of the found item`}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(entry.url)}
                        aria-label={`Remove photo ${index + 1}`}
                        className="absolute right-1.5 top-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white/95 text-neutral-700 shadow-sm transition-colors hover:bg-white hover:text-neutral-900 dark:bg-neutral-900/95 dark:text-neutral-300 dark:hover:text-neutral-100"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {canCaptureMore && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-3 text-center transition-colors hover:border-neutral-400 hover:bg-neutral-100/60 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800 cursor-pointer"
                    >
                      <Camera
                        className="h-5 w-5 text-neutral-400"
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                        Add photo
                      </span>
                    </button>
                  )}
                </div>
              )}

              {captureError && (
                <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
                  {captureError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  {capturedPhotos.length}/{MAX_FOUND_PHOTOS} photos taken
                </span>
                {capturedPhotos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onStepChange("details")}
                    className="inline-flex h-10 cursor-pointer items-center rounded-xl bg-[#E5192D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
                  >
                    Continue
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              {canCaptureMore && (
                <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-neutral-950">
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    aria-label="Live camera preview"
                    className={`h-full w-full object-cover ${
                      cameraState === "error" ? "hidden" : ""
                    }`}
                  />

                  {cameraState === "starting" && (
                    <div
                      role="status"
                      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950 text-sm font-medium text-white"
                    >
                      <Camera className="h-6 w-6" aria-hidden="true" />
                      Starting camera…
                    </div>
                  )}
                  {cameraState === "error" && (
                    <div
                      role="alert"
                      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950 px-6 text-center text-sm text-white"
                    >
                      <CameraOff
                        className="h-7 w-7 text-neutral-300"
                        aria-hidden="true"
                      />
                      <p>{cameraError}</p>
                    </div>
                  )}
                </div>
              )}

              {capturedPhotos.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {capturedPhotos.map((entry, index) => (
                    <div
                      key={entry.url}
                      className="relative aspect-square overflow-hidden rounded-lg border border-neutral-200 bg-neutral-950 dark:border-neutral-800"
                    >
                      <img
                        src={entry.url}
                        alt={`Captured photo ${index + 1} of the found item`}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(entry.url)}
                        aria-label={`Remove photo ${index + 1}`}
                        className="absolute right-1 top-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white/95 text-neutral-600 shadow-sm transition-colors hover:bg-white hover:text-neutral-900 dark:bg-neutral-900/95 dark:text-neutral-400 dark:hover:text-neutral-100"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {captureError && (
                <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
                  {captureError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  {capturedPhotos.length}/{MAX_FOUND_PHOTOS} photos taken
                </span>
                <div className="flex flex-wrap justify-end gap-2">
                  {canCaptureMore && (
                    <button
                      type="button"
                      onClick={handleCapture}
                      disabled={cameraState !== "ready"}
                      className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 ${
                        capturedPhotos.length === 0
                          ? "bg-[#E5192D] text-white hover:bg-[#c81424] focus-visible:ring-[#E5192D]"
                          : "border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      }`}
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      {capturedPhotos.length === 0
                        ? "Capture photo"
                        : "Take another"}
                    </button>
                  )}
                  {capturedPhotos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onStepChange("details")}
                      className="inline-flex h-10 cursor-pointer items-center rounded-xl bg-[#E5192D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
                    >
                      Continue
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {step === "details" && (
        <form
          onSubmit={handleDetailsSubmit}
          className="space-y-5 p-5 sm:p-6"
        >
          <div className="min-w-0 space-y-5">
          <div>
            <label htmlFor="found-item-title" className={labelClass}>
              What is it? <span className="text-[#E5192D]" aria-hidden="true">*</span>
            </label>
            <input
              id="found-item-title"
              name="title"
              type="text"
              required
              maxLength={100}
              value={itemTitle}
              onChange={(event) => {
                setItemTitle(event.target.value);
                setFormError(null);
              }}
              placeholder="Black backpack, iPhone 13…"
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="found-item-color" className={labelClass}>
                Primary color
              </label>
              <ColorPickerField
                id="found-item-color"
                value={color}
                onChange={(nextColor) => {
                  setColor(nextColor);
                  setFormError(null);
                }}
                disabled={isSubmitting}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="found-item-date" className={labelClass}>
                Date found <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <DatePickerField
                id="found-item-date"
                name="dateFound"
                value={dateFound}
                min={lostItemDate || undefined}
                max={localTodayDate()}
                disabled={isSubmitting}
                onChange={(nextDate) => {
                  setDateFound(nextDate);
                  setFormError(null);
                }}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="found-item-time" className={labelClass}>
                Approximate time found <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <TimePickerField
                id="found-item-time"
                name="timeFound"
                value={timeFound}
                minTime={getMinTimeForDate(dateFound, lostItemDate, lostItemTime)}
                maxTime={getMaxTimeForDate(dateFound)}
                disabled={isSubmitting}
                onChange={(nextTime) => {
                  setTimeFound(nextTime);
                  setFormError(null);
                }}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="found-item-location" className={labelClass}>
                Location found <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <input
                id="found-item-location"
                name="location"
                type="text"
                required
                maxLength={500}
                value={location}
                onChange={(event) => {
                  setLocation(event.target.value);
                  setFormError(null);
                }}
                placeholder="Where did you find it?"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="found-item-building" className={labelClass}>
              Building
            </label>
            <SelectDropdown
              id="found-item-building"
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
            <label htmlFor="found-item-description" className={labelClass}>
              Description
            </label>
            <textarea
              id="found-item-description"
              name="description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                setFormError(null);
              }}
              placeholder="Describe the item's appearance"
              className={`${inputClass} min-h-24 resize-y`}
            />
          </div>

          <div>
            <label htmlFor="found-item-important-details" className={labelClass}>
              Important details <span className="text-[#E5192D]" aria-hidden="true">*</span>
            </label>
            <textarea
              id="found-item-important-details"
              name="importantDetails"
              required
              rows={3}
              maxLength={2000}
              value={importantDetails}
              onChange={(event) => {
                setImportantDetails(event.target.value);
                setFormError(null);
              }}
              placeholder="Unique mark only the owner would know…"
              className={`${inputClass} min-h-24 resize-y`}
            />
          </div>

          </div>

          {formError && (
            <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
              {formError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => onStepChange("camera")}
              disabled={isSubmitting}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-neutral-200 dark:border-neutral-800 px-5 text-sm font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !canSubmitDetails}
              className={`inline-flex h-11 items-center justify-center rounded-xl bg-[#E5192D] px-5 text-sm font-bold text-white transition-colors hover:bg-[#c91424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:opacity-50 ${
                isSubmitting ? "disabled:cursor-wait" : "disabled:cursor-not-allowed"
              }`}
            >
              {isSubmitting ? "Submitting..." : "Submit details"}
            </button>
          </div>
        </form>
      )}

      {step === "confirmation" && (
        <div className="space-y-6 px-5 pt-2 pb-5 sm:px-6 sm:pb-6">
          <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            Bring the item to OSA for verification and safekeeping.
          </p>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex h-10 items-center rounded-xl bg-[#E5192D] px-5 text-xs font-bold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
