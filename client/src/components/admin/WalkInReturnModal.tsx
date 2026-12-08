import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { ColorPickerField } from "@/components/ColorPickerField";
import { DatePickerField } from "@/components/DatePickerField";
import { TimePickerField } from "@/components/TimePickerField";
import { SelectDropdown } from "@/components/SelectDropdown";
import { ITEM_BUILDINGS } from "@/data/itemBuildings";
import { useBuildings } from "@/hooks/useBuildings";
import { useIsMobileView } from "@/hooks/useIsMobileView";
import { useCreateWalkInReturn } from "@/hooks/useReturns";
import { localTodayDate } from "@/lib/date";
import {
  checkSchoolUserBySchoolId,
  type SchoolUserLookupMatch,
} from "@/services/claimService";
import { uploadImage } from "@/services/itemService";

interface WalkInReturnModalProps {
  open: boolean;
  itemId: string;
  itemTitle: string;
  itemColor?: string;
  onClose: () => void;
  onSuccess: () => void;
}

type WalkInStep = "camera" | "details" | "confirmation";
type CameraState = "starting" | "ready" | "error";
type LookupState = "idle" | "checking" | "found" | "not_found" | "error";
const MIN_SCHOOL_ID_LENGTH = 5;

const inputClass =
  "w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-100 px-3.5 py-3 text-sm transition-colors focus:border-neutral-400 focus:bg-white dark:focus:bg-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-200 dark:focus-visible:ring-neutral-700";

const labelClass =
  "mb-2 block text-xs font-bold text-neutral-700 dark:text-neutral-300";

function stopCameraStream(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function getCameraErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
      return "Camera permission was denied. Allow camera access in your browser to photograph the found item.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "No camera was found on this device. A live camera photo is required to record this found item.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "Your camera is in use by another app. Close it and try again.";
    }
  }
  return "We could not start your camera. Check browser permissions and try again.";
}

export function WalkInReturnModal({
  open,
  itemId,
  itemTitle,
  itemColor,
  onClose,
  onSuccess,
}: WalkInReturnModalProps) {
  const isMobileView = useIsMobileView();
  const [step, setStep] = useState<WalkInStep>("camera");

  // Exact live camera state from FoundReportFlow
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cameraState, setCameraState] = useState<CameraState>("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<Blob | null>(null);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  // Walk-in finder identity state (unified School ID lookup)
  const [schoolId, setSchoolId] = useState("");
  const [lookupState, setLookupState] = useState<LookupState>("idle");
  const [lookupRetryKey, setLookupRetryKey] = useState(0);
  const [matchedUser, setMatchedUser] = useState<SchoolUserLookupMatch | null>(
    null,
  );
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");

  // Exact return request fields from FoundReportFlow + required pickup instructions
  const [claimantTitle, setClaimantTitle] = useState(itemTitle ?? "");
  const [color, setColor] = useState(itemColor ?? "");
  const [dateFound, setDateFound] = useState("");
  const [timeFound, setTimeFound] = useState("");
  const [description, setDescription] = useState("");
  const [importantDetails, setImportantDetails] = useState("");
  const [location, setLocation] = useState("");
  const [building, setBuilding] = useState("");
  const [approvalInstructions, setApprovalInstructions] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const createWalkInReturn = useCreateWalkInReturn();
  const { data: buildings } = useBuildings();
  const buildingOptions =
    buildings?.map((entry) => entry.name) ?? ITEM_BUILDINGS;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Live camera preview (desktop only — mobile uses the native camera input instead).
  useEffect(() => {
    if (!open || step !== "camera" || capturedPhoto || isMobileView) return;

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
  }, [open, step, capturedPhoto, isMobileView]);

  useEffect(() => {
    if (!capturedPhoto) return;
    return () => URL.revokeObjectURL(capturedPhoto);
  }, [capturedPhoto]);

  // Unified School ID lookup
  useEffect(() => {
    if (!open || step !== "details") return;
    const trimmed = schoolId.trim();
    if (trimmed.length < MIN_SCHOOL_ID_LENGTH) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLookupState("checking");
      checkSchoolUserBySchoolId(trimmed)
        .then((res) => {
          if (cancelled) return;
          if (res.exists && res.userId) {
            setLookupState("found");
            setMatchedUser(
              res.user ?? {
                id: res.userId,
                firstName: "",
                lastName: "",
                name: trimmed,
                email: "",
                schoolId: trimmed,
              },
            );
          } else {
            setLookupState("not_found");
            setMatchedUser(null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setLookupState("error");
            setMatchedUser(null);
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, step, schoolId, lookupRetryKey]);

  if (!open) return null;

  const busy = isSubmitting || createWalkInReturn.isPending;

  const handleCapture = () => {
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
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCaptureError("Could not capture the photo. Please try again.");
          return;
        }
        setCaptureError(null);
        setUploadedPhotoUrl(null);
        setCapturedFile(blob);
        setCapturedPhoto(URL.createObjectURL(blob));
      },
      "image/jpeg",
      0.92,
    );
  };

  const handleNativeFileChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setCaptureError("Please choose an image file.");
      return;
    }
    if (capturedPhoto) URL.revokeObjectURL(capturedPhoto);
    setCaptureError(null);
    setUploadedPhotoUrl(null);
    setCapturedFile(file);
    setCapturedPhoto(URL.createObjectURL(file));
    event.target.value = "";
  };

  const handleRetake = () => {
    if (capturedPhoto) URL.revokeObjectURL(capturedPhoto);
    setCameraState("starting");
    setCameraError(null);
    setUploadedPhotoUrl(null);
    setCapturedFile(null);
    setCapturedPhoto(null);
    setCaptureError(null);
    setStep("camera");
  };

  const handleDetailsSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setFormError(null);

    const trimmedSchoolId = schoolId.trim();
    const trimmedFirstName = firstName.trim();
    const trimmedLastName = lastName.trim();

    if (trimmedSchoolId.length < MIN_SCHOOL_ID_LENGTH) {
      setFormError(
        `School ID must be at least ${MIN_SCHOOL_ID_LENGTH} characters.`,
      );
      return;
    }
    if (lookupState === "not_found") {
      if (!trimmedFirstName || !trimmedLastName) {
        setFormError("Enter the finder's first name and last name.");
        return;
      }
    } else if (lookupState !== "found" || !matchedUser) {
      setFormError("Please wait while we verify the School ID.");
      return;
    }

    if (
      !claimantTitle.trim() ||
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

    const trimmedInstructions = approvalInstructions.trim();
    if (!trimmedInstructions) {
      setFormError("Enter pickup instructions for the owner.");
      return;
    }

    setIsSubmitting(true);
    try {
      let photoUrl = uploadedPhotoUrl;
      if (!photoUrl && capturedFile) {
        photoUrl = await uploadImage(capturedFile, "found-item.jpg");
        setUploadedPhotoUrl(photoUrl);
      }
      const evidence = photoUrl ? [photoUrl] : [];

      const commonPayload = {
        itemId,
        claimantTitle: claimantTitle.trim(),
        color: color.trim() || undefined,
        building: building.trim() || undefined,
        dateLost: dateFound,
        timeLost: timeFound,
        location: location.trim(),
        details: description.trim(),
        importantDetails: importantDetails.trim(),
        evidence,
        approvalInstructions: trimmedInstructions,
      };

      if (lookupState === "found" && matchedUser) {
        await createWalkInReturn.mutateAsync({
          ...commonPayload,
          mode: "account",
          userId: matchedUser.id,
        });
      } else {
        await createWalkInReturn.mutateAsync({
          ...commonPayload,
          mode: "guest",
          fullName: `${trimmedFirstName} ${trimmedLastName}`,
          schoolId: trimmedSchoolId,
        });
      }
      toast.success("Walk-in return recorded.");
      setStep("confirmation");
    } catch (error) {
      const data = (
        error as {
          response?: {
            data?: { message?: string; errors?: { message?: string }[] };
          };
        }
      )?.response?.data;
      setFormError(
        data?.errors?.[0]?.message ??
          data?.message ??
          "We couldn't record the walk-in return. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const trimmedSchoolId = schoolId.trim();
  const canSubmitDetails = Boolean(
    trimmedSchoolId.length >= MIN_SCHOOL_ID_LENGTH &&
      ((lookupState === "found" && matchedUser) ||
        (lookupState === "not_found" &&
          firstName.trim().length > 0 &&
          lastName.trim().length > 0)) &&
      claimantTitle.trim() &&
      importantDetails.trim() &&
      location.trim() &&
      dateFound &&
      timeFound &&
      approvalInstructions.trim(),
  );

  const title =
    step === "camera"
      ? "Photograph the found item"
      : step === "details"
        ? "Describe the item found"
        : "Walk-In Return Recorded";

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby="walkin-return-title"
      onCancel={(event) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        if (step === "confirmation") {
          onSuccess();
        } else {
          onClose();
        }
      }}
      onClose={() => {
        if (step === "confirmation") {
          onSuccess();
        } else {
          onClose();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          if (step === "confirmation") {
            onSuccess();
          } else {
            onClose();
          }
        }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-4xl overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-0 text-left text-neutral-900 dark:text-neutral-100 shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs"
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
            id="walkin-return-title"
            className="text-base font-bold text-neutral-900 dark:text-neutral-100"
          >
            {title}
          </h2>
          {step === "camera" && (
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Take a photo of the item.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => (step === "confirmation" ? onSuccess() : onClose())}
          disabled={busy}
          aria-label="Close walk-in return flow"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-400 dark:text-neutral-500 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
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
              {capturedPhoto ? (
                <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-neutral-950">
                  <img
                    src={capturedPhoto}
                    alt="Captured photo of the found item"
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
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
                    Opens your camera
                  </span>
                </button>
              )}

              {captureError && (
                <p
                  role="alert"
                  className="text-sm font-medium text-red-700 dark:text-red-400"
                >
                  {captureError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                {capturedPhoto ? (
                  <>
                    <button
                      type="button"
                      onClick={handleRetake}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 dark:border-neutral-800 px-4 text-sm font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Retake
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep("details")}
                      className="inline-flex h-10 items-center rounded-xl bg-[#E5192D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
                    >
                      Continue
                    </button>
                  </>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleNativeFileChange}
                className="sr-only"
                aria-hidden="true"
                tabIndex={-1}
              />
              <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-neutral-950">
                {capturedPhoto ? (
                  <img
                    src={capturedPhoto}
                    alt="Captured photo of the found item"
                    className="h-full w-full object-contain"
                  />
                ) : (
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
                )}

                {cameraState === "starting" && !capturedPhoto && (
                  <div
                    role="status"
                    className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950 text-sm font-medium text-white"
                  >
                    <Camera className="h-6 w-6" aria-hidden="true" />
                    Starting camera…
                  </div>
                )}
                {cameraState === "error" && !capturedPhoto && (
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

              {captureError && (
                <p
                  role="alert"
                  className="text-sm font-medium text-red-700 dark:text-red-400"
                >
                  {captureError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                {capturedPhoto ? (
                  <>
                    <button
                      type="button"
                      onClick={handleRetake}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 dark:border-neutral-800 px-4 text-sm font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Retake
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep("details")}
                      className="inline-flex h-10 items-center rounded-xl bg-[#E5192D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
                    >
                      Continue
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 dark:border-neutral-800 px-4 text-sm font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                    >
                      Upload photo
                    </button>
                    <button
                      type="button"
                      onClick={handleCapture}
                      disabled={cameraState !== "ready"}
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#E5192D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-neutral-300"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      Capture photo
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {step === "details" && (
        <form
          onSubmit={handleDetailsSubmit}
          className="max-h-[82vh] space-y-5 overflow-y-auto p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,230px)_minmax(0,1fr)] md:items-start">
            {/* Left column: Walk-In Finder Identity (unified School ID lookup) */}
            <div className="space-y-3 rounded-xl border border-neutral-200 dark:border-neutral-800 p-4 md:sticky md:top-0">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Finder details
              </h3>
              <div>
                <label htmlFor="walkin-return-school-id" className={labelClass}>
                  School ID{" "}
                  <span className="text-[#E5192D]" aria-hidden="true">*</span>
                </label>
                <input
                  id="walkin-return-school-id"
                  type="text"
                  value={schoolId}
                  onChange={(event) => {
                    const value = event.target.value;
                    setSchoolId(value);
                    setFormError(null);
                    setMatchedUser(null);
                    setFirstName("");
                    setLastName("");
                    setLookupState(
                      value.trim().length >= MIN_SCHOOL_ID_LENGTH
                        ? "checking"
                        : "idle",
                    );
                  }}
                  placeholder="e.g. 2021-00318"
                  autoComplete="off"
                  maxLength={30}
                  className={inputClass}
                />
                {trimmedSchoolId.length > 0 &&
                  trimmedSchoolId.length < MIN_SCHOOL_ID_LENGTH && (
                    <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      School ID must be at least {MIN_SCHOOL_ID_LENGTH} characters.
                    </p>
                  )}
              </div>

              {lookupState === "checking" && (
                <p className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  Checking School ID…
                </p>
              )}

              {lookupState === "error" && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
                >
                  <span className="flex items-start gap-1.5">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    Could not verify School ID. Please check your connection and try again.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLookupState("checking");
                      setLookupRetryKey((k) => k + 1);
                    }}
                    className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 dark:border-red-500/40 dark:bg-neutral-900 dark:text-red-300 dark:hover:bg-red-500/20"
                  >
                    Retry
                  </button>
                </div>
              )}

              {lookupState === "found" && matchedUser && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    Registered user found
                  </div>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                    <dt className="text-emerald-700/80 dark:text-emerald-400/80">
                      Name
                    </dt>
                    <dd className="font-semibold">{matchedUser.name}</dd>
                    <dt className="text-emerald-700/80 dark:text-emerald-400/80">
                      School ID
                    </dt>
                    <dd className="font-mono">
                      {matchedUser.schoolId || schoolId.trim()}
                    </dd>
                    {matchedUser.email && (
                      <>
                        <dt className="text-emerald-700/80 dark:text-emerald-400/80">
                          Email
                        </dt>
                        <dd className="truncate">{matchedUser.email}</dd>
                      </>
                    )}
                  </dl>
                </div>
              )}

              {lookupState === "not_found" && (
                <div className="space-y-3">
                  <p
                    role="status"
                    className="flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                  >
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      No registered account found for this School ID. Enter the
                      finder&apos;s name below to continue.
                    </span>
                  </p>
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="walkin-return-first-name"
                        className={labelClass}
                      >
                        First name{" "}
                        <span className="text-[#E5192D]" aria-hidden="true">*</span>
                      </label>
                      <input
                        id="walkin-return-first-name"
                        type="text"
                        required
                        maxLength={60}
                        value={firstName}
                        onChange={(event) => {
                          setFirstName(event.target.value);
                          setFormError(null);
                        }}
                        placeholder="e.g. Juan"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="walkin-return-last-name"
                        className={labelClass}
                      >
                        Last name{" "}
                        <span className="text-[#E5192D]" aria-hidden="true">*</span>
                      </label>
                      <input
                        id="walkin-return-last-name"
                        type="text"
                        required
                        maxLength={60}
                        value={lastName}
                        onChange={(event) => {
                          setLastName(event.target.value);
                          setFormError(null);
                        }}
                        placeholder="e.g. Dela Cruz"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right column: Item details */}
            <div className="min-w-0 space-y-5">
            <div>
              <label htmlFor="walkin-found-item-title" className={labelClass}>
                What is it? <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <input
                id="walkin-found-item-title"
                name="title"
                type="text"
                required
                maxLength={100}
                value={claimantTitle}
                onChange={(event) => {
                  setClaimantTitle(event.target.value);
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
                <label htmlFor="walkin-found-item-color" className={labelClass}>
                  Primary color
                </label>
                <ColorPickerField
                  id="walkin-found-item-color"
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
                <label htmlFor="walkin-found-item-date" className={labelClass}>
                  Date found <span className="text-[#E5192D]" aria-hidden="true">*</span>
                </label>
                <DatePickerField
                  id="walkin-found-item-date"
                  name="dateFound"
                  value={dateFound}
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
                <label htmlFor="walkin-found-item-time" className={labelClass}>
                  Approximate time found{" "}
                  <span className="text-[#E5192D]" aria-hidden="true">*</span>
                </label>
                <TimePickerField
                  id="walkin-found-item-time"
                  name="timeFound"
                  value={timeFound}
                  disabled={isSubmitting}
                  onChange={(nextTime) => {
                    setTimeFound(nextTime);
                    setFormError(null);
                  }}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="walkin-found-item-location" className={labelClass}>
                  Location found{" "}
                  <span className="text-[#E5192D]" aria-hidden="true">*</span>
                </label>
                <input
                  id="walkin-found-item-location"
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
              <label htmlFor="walkin-found-item-building" className={labelClass}>
                Building
              </label>
              <SelectDropdown
                id="walkin-found-item-building"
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
              <label htmlFor="walkin-found-item-description" className={labelClass}>
                Description
              </label>
              <textarea
                id="walkin-found-item-description"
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
              <label
                htmlFor="walkin-found-item-important-details"
                className={labelClass}
              >
                Important details{" "}
                <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <textarea
                id="walkin-found-item-important-details"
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

            <div>
              <label htmlFor="walkin-return-instructions" className={labelClass}>
                Pickup instructions for owner{" "}
                <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <input
                id="walkin-return-instructions"
                type="text"
                required
                maxLength={500}
                value={approvalInstructions}
                onChange={(event) => {
                  setApprovalInstructions(event.target.value);
                  setFormError(null);
                }}
                placeholder="e.g. Bring valid School ID to OSA Window 2, 8 AM–5 PM"
                className={inputClass}
              />
            </div>
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="text-sm font-medium text-red-700 dark:text-red-400"
            >
              {formError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setStep("camera")}
              disabled={busy}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-neutral-200 dark:border-neutral-800 px-5 text-sm font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </button>
            <button
              type="submit"
              disabled={busy || !canSubmitDetails}
              className={`inline-flex h-11 items-center justify-center rounded-xl bg-[#E5192D] px-5 text-sm font-bold text-white transition-colors hover:bg-[#c91424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:opacity-50 ${
                busy ? "disabled:cursor-wait" : "disabled:cursor-not-allowed"
              }`}
            >
              {busy ? "Submitting..." : "Submit details"}
            </button>
          </div>
        </form>
      )}

      {step === "confirmation" && (
        <div className="space-y-6 px-5 pt-2 pb-5 sm:px-6 sm:pb-6">
          <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            The item has been marked as received by OSA and approved. The owner
            has been notified with their Pickup QR Pass.
          </p>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onSuccess}
              className="inline-flex h-10 items-center rounded-xl bg-[#E5192D] px-5 text-xs font-bold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
