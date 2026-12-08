import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Lock,
  X,
} from "lucide-react";
import { ColorPickerField } from "@/components/ColorPickerField";
import { DatePickerField } from "@/components/DatePickerField";
import { TimePickerField } from "@/components/TimePickerField";
import { SelectDropdown } from "@/components/SelectDropdown";
import {
  MAX_POST_IMAGES,
  selectAddableImageFiles,
} from "./createPostImages";
import { ITEM_CATEGORIES } from "@/data/itemCategories";
import { ITEM_BUILDINGS } from "@/data/itemBuildings";
import { useBuildings } from "@/hooks/useBuildings";
import { useIsMobileView } from "@/hooks/useIsMobileView";
import type { Item } from "@/data/mockItems";
import { toClientItem } from "@/lib/itemAdapter";
import { useCreateItem, useUpdateItem } from "@/hooks/useItems";
import {
  formatCategoryLabel,
  getCategoryUuid,
  isOtherCategory,
  useCategories,
  useCategoryMap,
} from "@/hooks/useCategories";
import { checkSchoolUserBySchoolId } from "@/services/claimService";
import { uploadFoundImage, uploadImages } from "@/services/itemService";
import {
  getMaxTimeForDate,
  isDateTimeInFuture,
  localTodayDate,
} from "@/lib/date";
import toast from "react-hot-toast";

export interface CreatePostDraft {
  key: string;
  type: "lost" | "found";
  title: string;
  color?: string;
  date?: string;
  time?: string;
  building?: string;
  location?: string;
  description?: string;
  importantDetails?: string;
  category?: Item["category"] | "";
  customCategory?: string;
  images?: string[];
}

interface CreatePostFormProps {
  active: boolean;
  onAddItem: (newItem: Item) => void;
  onUpdateItem?: (updatedItem: Item) => void;
  onSubmitted: () => void;
  initialType?: "lost" | "found";
  initialItem?: Item | null;
  initialDraft?: CreatePostDraft | null;
  postedAsStaff?: boolean;
  onDirtyChange?: (isDirty: boolean) => void;
}

const DEFAULT_DESCRIPTION_PLACEHOLDER = "No additional description provided.";
const MIN_SCHOOL_ID_LENGTH = 5;

function isValidEmailOrPhone(value: string): boolean {
  const trimmed = value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  if (/^[+\d\s().-]+$/.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }
  return false;
}

function splitDateTime(item: Item): { date: string; time: string } {
  if (item.dateTime) {
    const parsed = new Date(item.dateTime);
    if (!Number.isNaN(parsed.getTime())) {
      return {
        date: item.dateTime.slice(0, 10),
        time: item.dateTime.slice(11, 16),
      };
    }
  }
  return { date: item.date, time: "" };
}

const inputClass =
  "w-full h-11 px-3.5 text-sm bg-white border border-neutral-200 dark:bg-neutral-900 dark:border-neutral-700 rounded-xl text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-neutral-400 dark:focus:border-neutral-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-200 dark:focus-visible:ring-neutral-700 aria-[invalid=true]:border-[#E5192D] aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-[#E5192D]/30 transition-colors";

const labelClass =
  "block text-[11px] font-bold text-neutral-500 dark:text-neutral-400 mb-1.5";

type FieldId =
  | "report-title"
  | "report-color"
  | "report-date"
  | "report-time"
  | "report-building"
  | "report-location"
  | "report-category"
  | "report-custom-category"
  | "report-description"
  | "report-important-details"
  | "report-owner-school-id"
  | "report-walkin-owner-name"
  | "report-walkin-owner-contact";

type FieldErrors = Partial<Record<FieldId, string>>;

function FieldError({
  fieldId,
  message,
}: {
  fieldId: FieldId;
  message?: string;
}) {
  if (!message) return null;
  return (
    <p
      id={`${fieldId}-error`}
      role="alert"
      className="mt-1.5 text-[11px] font-medium text-[#E5192D] dark:text-red-400"
    >
      {message}
    </p>
  );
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

function getPublishErrorMessage(error: unknown): string {
  const data = (
    error as {
      response?: {
        data?: {
          message?: string;
          errors?: Array<{ field?: string; message?: string }>;
        };
      };
    }
  )?.response?.data;
  const details = data?.errors
    ?.map((issue) => issue.message)
    .filter((message): message is string => Boolean(message))
    .join(" ");
  if (data?.message && details) return `${data.message}: ${details}`;
  if (data?.message) return data.message;
  if (error instanceof Error) return error.message;
  return "Could not publish your report. Please try again.";
}

export const CreatePostForm: React.FC<CreatePostFormProps> = ({
  active,
  onAddItem,
  onUpdateItem,
  onSubmitted,
  initialType = "lost",
  initialItem = null,
  initialDraft = null,
  postedAsStaff = false,
  onDirtyChange,
}) => {
  const createItemMutation = useCreateItem();
  const updateItemMutation = useUpdateItem();
  const categoryMap = useCategoryMap();
  const { data: serverCategories } = useCategories();
  const categoryOptions = serverCategories
    ? serverCategories.map((entry) => ({
        id: entry.name,
        label: formatCategoryLabel(entry.name),
      }))
    : ITEM_CATEGORIES;
  const { data: buildings } = useBuildings();
  const buildingOptions = buildings?.map((entry) => entry.name) ?? ITEM_BUILDINGS;
  const isMobileView = useIsMobileView();
  const isEditing = initialItem !== null;
  const [type, setType] = useState<"lost" | "found">(initialItem?.type ?? initialType);
  const [title, setTitle] = useState("");
  const [color, setColor] = useState("");
  const [dateValue, setDateValue] = useState("");
  const [timeValue, setTimeValue] = useState("");
  const [building, setBuilding] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [importantDetails, setImportantDetails] = useState("");
  const [category, setCategory] = useState<Item["category"] | "">("");
  const [customCategory, setCustomCategory] = useState("");
  const [foundImages, setFoundImages] = useState<string[]>([]);
  const [foundFileMap, setFoundFileMap] = useState<Record<string, File | Blob>>({});
  const [foundImagesChanged, setFoundImagesChanged] = useState(false);
  const [lostImages, setLostImages] = useState<string[]>([]);
  const [lostFileMap, setLostFileMap] = useState<Record<string, File | Blob>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const foundUrlsRef = useRef<string[]>([]);
  const lostUrlsRef = useRef<string[]>([]);
  const [photoRequiredError, setPhotoRequiredError] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [touchedFields, setTouchedFields] = useState<
    Partial<Record<FieldId, boolean>>
  >({});

  // Staff/Admin Lost item owner attribution (auto-detected by School ID)
  const [ownerSchoolIdInput, setOwnerSchoolIdInput] = useState("");
  const [ownerLookupState, setOwnerLookupState] = useState<
    "idle" | "checking" | "found" | "not_found" | "error"
  >("idle");
  const [ownerLookupRetryKey, setOwnerLookupRetryKey] = useState(0);
  const [matchedOwnerUserId, setMatchedOwnerUserId] = useState<string | null>(
    null,
  );
  const [walkInOwnerName, setWalkInOwnerName] = useState("");
  const [walkInOwnerContact, setWalkInOwnerContact] = useState("");

  useEffect(() => {
    if (!postedAsStaff || isEditing) {
      return;
    }
    const trimmed = ownerSchoolIdInput.trim();
    if (trimmed.length < MIN_SCHOOL_ID_LENGTH) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setOwnerLookupState("checking");
      checkSchoolUserBySchoolId(trimmed)
        .then((res) => {
          if (cancelled) return;
          if (res.exists && res.userId) {
            setOwnerLookupState("found");
            setMatchedOwnerUserId(res.userId);
          } else {
            setOwnerLookupState("not_found");
            setMatchedOwnerUserId(null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setOwnerLookupState("error");
            setMatchedOwnerUserId(null);
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [postedAsStaff, isEditing, type, ownerSchoolIdInput, ownerLookupRetryKey]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement>(null);
  const mobileUploadInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraState, setCameraState] = useState<
    "idle" | "starting" | "ready" | "error"
  >("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Sync all fields when activated: prefill from the item being edited or a
  // passed-in draft (e.g. from a rejected claim), otherwise start blank.
  const [prevFormSync, setPrevFormSync] = useState({
    active: false,
    itemId: null as string | null,
    draftKey: null as string | null,
    initialType: initialType as "lost" | "found",
  });
  if (
    active !== prevFormSync.active ||
    (initialItem?.id ?? null) !== prevFormSync.itemId ||
    (initialDraft?.key ?? null) !== prevFormSync.draftKey ||
    (!initialItem && !initialDraft && initialType !== prevFormSync.initialType)
  ) {
    setPrevFormSync({
      active,
      itemId: initialItem?.id ?? null,
      draftKey: initialDraft?.key ?? null,
      initialType,
    });
    setPhotoRequiredError(false);
    setFieldErrors({});
    setTouchedFields({});
    if (active) {
      // Reset the camera preview state for a fresh capture session.
      setCameraState("starting");
      setCameraError(null);
    }
    if (active) {
      if (initialItem) {
        const { date, time } = splitDateTime(initialItem);
        setType(initialItem.type);
        setTitle(initialItem.title);
        setColor(initialItem.color ?? "");
        setDateValue(date);
        setTimeValue(time);
        setBuilding(initialItem.building ?? "");
        setLocation(initialItem.location);
        setDescription(
          initialItem.description === DEFAULT_DESCRIPTION_PLACEHOLDER
            ? ""
            : initialItem.description,
        );
        setImportantDetails(initialItem.confidentialInfo ?? "");
        setCategory(initialItem.category);
        setCustomCategory(initialItem.customCategory ?? "");
        const existingImages = (
          initialItem.images && initialItem.images.length > 0
            ? initialItem.images
            : initialItem.image
              ? [initialItem.image]
              : []
        ).slice(0, MAX_POST_IMAGES);
        setFoundImages(initialItem.type === "found" ? existingImages : []);
        setFoundFileMap({});
        setFoundImagesChanged(false);
        setLostImages(initialItem.type === "lost" ? existingImages : []);
        setLostFileMap({});
      } else if (initialDraft) {
        setType(initialDraft.type);
        setTitle(initialDraft.title);
        setColor(initialDraft.color ?? "");
        setDateValue(initialDraft.date ?? "");
        setTimeValue(initialDraft.time ?? "");
        setBuilding(initialDraft.building ?? "");
        setLocation(initialDraft.location ?? "");
        setDescription(
          initialDraft.description === DEFAULT_DESCRIPTION_PLACEHOLDER
            ? ""
            : (initialDraft.description ?? ""),
        );
        setImportantDetails(initialDraft.importantDetails ?? "");
        setCategory(initialDraft.category ?? "");
        setCustomCategory(initialDraft.customCategory ?? "");
        setFoundImages(
          initialDraft.type === "found"
            ? (initialDraft.images ?? []).slice(0, MAX_POST_IMAGES)
            : [],
        );
        setFoundFileMap({});
        setFoundImagesChanged(false);
        setLostImages(
          initialDraft.type === "lost"
            ? (initialDraft.images ?? []).slice(0, MAX_POST_IMAGES)
            : [],
        );
        setLostFileMap({});
      } else {
        setType(initialType);
        setTitle("");
        setColor("");
        setDateValue("");
        setTimeValue("");
        setBuilding("");
        setLocation("");
        setDescription("");
        setImportantDetails("");
        setCategory("");
        setCustomCategory("");
        setFoundImages([]);
        setFoundFileMap({});
        setFoundImagesChanged(false);
        setLostImages([]);
        setLostFileMap({});
      }
    }
  }

  // Avoid leaking object URLs created for uploaded previews.
  useEffect(
    () => () => {
      foundUrlsRef.current.forEach((url) => {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      });
      lostUrlsRef.current.forEach((url) => {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      });
    },
    [],
  );

  // foundUrlsRef / lostUrlsRef track created object URLs for revocation only.
  // They must never alias state arrays.

  // Live camera for found-item photos (desktop only): runs while the form is
  // active on the Found tab and fewer than MAX_POST_IMAGES photos are captured.
  // Mobile uses the native camera file input instead.
  const needsLiveCamera =
    active &&
    type === "found" &&
    !isMobileView &&
    foundImages.length < MAX_POST_IMAGES;

  useEffect(() => {
    if (!needsLiveCamera) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    const videoElement = videoRef.current;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraError(
            "Camera access is unavailable. Use a secure connection and a browser that supports camera access.",
          );
          setCameraState("error");
        }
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
  }, [needsLiveCamera]);

  const resetValidationAndAttributionOnTabSwitch = () => {
    setFieldErrors({});
    setTouchedFields({});
    setPhotoRequiredError(false);
    if (postedAsStaff) {
      setOwnerSchoolIdInput("");
      setOwnerLookupState("idle");
      setMatchedOwnerUserId(null);
      setWalkInOwnerName("");
      setWalkInOwnerContact("");
    }
  };

  const handleLostTabSelect = () => {
    if (type === "lost") return;
    resetValidationAndAttributionOnTabSwitch();
    setType("lost");
  };

  const handleFoundTabSelect = () => {
    if (type === "found") return;
    resetValidationAndAttributionOnTabSwitch();
    setType("found");
    if (foundImages.length < MAX_POST_IMAGES) {
      setCameraState("starting");
      setCameraError(null);
    }
  };

  const handleTakePhoto = () => {
    if (foundImages.length >= MAX_POST_IMAGES) {
      toast.error(`You can attach up to ${MAX_POST_IMAGES} pictures.`);
      return;
    }
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      toast.error("The camera preview is not ready. Try again in a moment.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      toast.error("Could not capture the photo. Please try again.");
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        toast.error("Could not capture the photo. Please try again.");
        return;
      }
      const previewUrl = URL.createObjectURL(blob);
      foundUrlsRef.current.push(previewUrl);
      setFoundImages((current) => {
        if (current.length >= MAX_POST_IMAGES) {
          URL.revokeObjectURL(previewUrl);
          return current;
        }
        return [...current, previewUrl];
      });
      setFoundFileMap((current) => ({ ...current, [previewUrl]: blob }));
      setFoundImagesChanged(true);
      setPhotoRequiredError(false);
    }, "image/jpeg", 0.92);
  };

  const handleRemoveFoundImage = (previewToRemove: string) => {
    const wasAtMax = foundImages.length >= MAX_POST_IMAGES;
    if (previewToRemove.startsWith("blob:")) {
      URL.revokeObjectURL(previewToRemove);
    }
    foundUrlsRef.current = foundUrlsRef.current.filter(
      (url) => url !== previewToRemove,
    );
    setFoundImages((current) =>
      current.filter((preview) => preview !== previewToRemove),
    );
    setFoundFileMap((current) => {
      if (!(previewToRemove in current)) return current;
      const next = { ...current };
      delete next[previewToRemove];
      return next;
    });
    setFoundImagesChanged(true);
    if (wasAtMax && !isMobileView) {
      setCameraState("starting");
      setCameraError(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      e.target.value = "";
      return;
    }
    if (foundImages.length >= MAX_POST_IMAGES) {
      toast.error(`You can attach up to ${MAX_POST_IMAGES} pictures.`);
      e.target.value = "";
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    foundUrlsRef.current.push(previewUrl);
    setFoundImages((current) => [...current, previewUrl]);
    setFoundFileMap((current) => ({ ...current, [previewUrl]: file }));
    setFoundImagesChanged(true);
    setPhotoRequiredError(false);
    // Reset so picking the same file twice still fires onChange.
    e.target.value = "";
  };

  const handleLostFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files ?? []);
    if (selectedFiles.length === 0) return;
    const addable = selectAddableImageFiles(lostImages.length, selectedFiles);
    if (addable.length === 0) {
      if (selectedFiles.some((file) => !file.type.startsWith("image/"))) {
        toast.error("Please choose image files.");
      } else {
        toast.error(`You can attach up to ${MAX_POST_IMAGES} pictures.`);
      }
      e.target.value = "";
      return;
    }
    const newUrls = addable.map((file) => URL.createObjectURL(file));
    lostUrlsRef.current.push(...newUrls);
    setLostImages((current) => [...current, ...newUrls]);
    setLostFileMap((current) => {
      const next = { ...current };
      newUrls.forEach((url, index) => {
        next[url] = addable[index];
      });
      return next;
    });
    setPhotoRequiredError(false);
    if (addable.length < selectedFiles.length) {
      toast.error(`You can attach up to ${MAX_POST_IMAGES} pictures.`);
    }
    e.target.value = "";
  };

  const handleRemoveLostImage = (previewToRemove: string) => {
    if (previewToRemove.startsWith("blob:")) {
      URL.revokeObjectURL(previewToRemove);
    }
    lostUrlsRef.current = lostUrlsRef.current.filter(
      (url) => url !== previewToRemove,
    );
    setLostImages((current) =>
      current.filter((preview) => preview !== previewToRemove),
    );
    setLostFileMap((current) => {
      if (!(previewToRemove in current)) return current;
      const next = { ...current };
      delete next[previewToRemove];
      return next;
    });
  };

  const handleFieldChange = (e: React.ChangeEvent<HTMLFormElement>) => {
    const fieldId = (e.target as HTMLElement).id as FieldId;
    if (fieldId) {
      setTouchedFields((current) =>
        current[fieldId] ? current : { ...current, [fieldId]: true },
      );
    }
    setFieldErrors((current) => {
      if (!current[fieldId]) return current;
      const next = { ...current };
      delete next[fieldId];
      return next;
    });
  };

  const handleFieldBlur = (e: React.FocusEvent<HTMLFormElement>) => {
    const fieldId = (e.target as HTMLElement).id as FieldId;
    if (!fieldId) return;
    setTouchedFields((current) =>
      current[fieldId] ? current : { ...current, [fieldId]: true },
    );
  };

  const validateFields = (): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedTitle = title.trim();
    const trimmedLocation = location.trim();
    const trimmedDescription = description.trim();
    const trimmedDetails = importantDetails.trim();

    if (!trimmedTitle) {
      errors["report-title"] = "Enter what the item is.";
    } else if (trimmedTitle.length < 2) {
      errors["report-title"] = "Use at least 2 characters.";
    } else if (trimmedTitle.length > 100) {
      errors["report-title"] = "Keep the title to 100 characters or fewer.";
    }

    if (color.trim().length > 50) {
      errors["report-color"] = "Use 50 characters or fewer.";
    }

    if (!dateValue) {
      errors["report-date"] = "Choose the date.";
    } else {
      const parsedDate = new Date(`${dateValue}T00:00:00Z`);
      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== dateValue
      ) {
        errors["report-date"] = "Enter a valid date.";
      } else if (dateValue > localTodayDate()) {
        errors["report-date"] = "The date cannot be in the future.";
      }
    }

    if (!timeValue) {
      errors["report-time"] = "Choose the approximate time.";
    } else if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeValue)) {
      errors["report-time"] = "Enter a valid time.";
    } else if (dateValue && isDateTimeInFuture(dateValue, timeValue)) {
      errors["report-time"] = "The time cannot be in the future.";
    }

    if (building.trim().length > 100) {
      errors["report-building"] = "Use 100 characters or fewer.";
    }

    if (!trimmedLocation) {
      errors["report-location"] =
        type === "lost"
          ? "Enter where you lost the item."
          : "Enter where you found the item.";
    } else if (trimmedLocation.length > 500) {
      errors["report-location"] = "Use 500 characters or fewer.";
    }

    if (!categoryOptions.some((option) => option.id === category)) {
      errors["report-category"] = "Choose a category.";
    } else if (isOtherCategory(category)) {
      const trimmedCustomCategory = customCategory.trim();
      if (!trimmedCustomCategory) {
        errors["report-custom-category"] =
          "Specify what type of category it is.";
      } else if (trimmedCustomCategory.length < 2) {
        errors["report-custom-category"] = "Use at least 2 characters.";
      } else if (trimmedCustomCategory.length > 80) {
        errors["report-custom-category"] = "Use 80 characters or fewer.";
      }
    }

    if (trimmedDescription && trimmedDescription.length < 10) {
      errors["report-description"] =
        "Use at least 10 characters, or leave it blank.";
    } else if (trimmedDescription.length > 2000) {
      errors["report-description"] = "Use 2,000 characters or fewer.";
    }

    if (!trimmedDetails) {
      errors["report-important-details"] =
        "Add a detail only the owner would know.";
    } else if (trimmedDetails.length > 2000) {
      errors["report-important-details"] = "Use 2,000 characters or fewer.";
    }

    if (postedAsStaff && !isEditing) {
      const personRole = type === "found" ? "finder" : "owner";
      if (ownerSchoolIdInput.trim().length < MIN_SCHOOL_ID_LENGTH) {
        errors["report-owner-school-id"] = `School ID must be at least ${MIN_SCHOOL_ID_LENGTH} characters.`;
      } else if (ownerLookupState === "checking") {
        errors["report-owner-school-id"] =
          "Checking School ID. Please wait a moment.";
      } else if (ownerLookupState === "error") {
        errors["report-owner-school-id"] =
          "Could not verify School ID. Please try again.";
      } else if (ownerLookupState === "not_found" || !matchedOwnerUserId) {
        if (walkInOwnerName.trim().length < 2) {
          errors["report-walkin-owner-name"] =
            `Enter the ${personRole}'s full name (at least 2 characters).`;
        }
        if (!isValidEmailOrPhone(walkInOwnerContact)) {
          errors["report-walkin-owner-contact"] =
            "Enter a valid email address or phone number.";
        }
      }
    }

    return errors;
  };

  const liveFieldErrors = validateFields();

  const visibleFieldError = (fieldId: FieldId): string | undefined =>
    fieldErrors[fieldId] ??
    (touchedFields[fieldId] ? liveFieldErrors[fieldId] : undefined);

  const errorProps = (fieldId: FieldId) => {
    const message = visibleFieldError(fieldId);
    return {
      "aria-invalid": message ? true : undefined,
      "aria-describedby": message ? `${fieldId}-error` : undefined,
    };
  };

  const isFormComplete =
    Object.keys(liveFieldErrors).length === 0 &&
    (type !== "found" || foundImages.length > 0);

  const hasEditChanges = (() => {
    if (!initialItem) return false;
    const initialDateTime = splitDateTime(initialItem);
    const initialDescription =
      initialItem.description === DEFAULT_DESCRIPTION_PLACEHOLDER
        ? ""
        : initialItem.description;
    const initialExistingImages = (
      initialItem.images && initialItem.images.length > 0
        ? initialItem.images
        : initialItem.image
          ? [initialItem.image]
          : []
    ).slice(0, MAX_POST_IMAGES);
    const currentImages = type === "found" ? foundImages : lostImages;
    const imagesChanged =
      (type === "found" && foundImagesChanged) ||
      currentImages.length !== initialExistingImages.length ||
      currentImages.some((url, index) => url !== initialExistingImages[index]);

    return (
      title.trim() !== initialItem.title.trim() ||
      color.trim() !== (initialItem.color ?? "").trim() ||
      dateValue !== initialDateTime.date ||
      timeValue !== initialDateTime.time ||
      building.trim() !== (initialItem.building ?? "").trim() ||
      location.trim() !== initialItem.location.trim() ||
      description.trim() !== initialDescription.trim() ||
      importantDetails.trim() !== (initialItem.confidentialInfo ?? "").trim() ||
      category !== initialItem.category ||
      (isOtherCategory(category)
        ? customCategory.trim() !== (initialItem.customCategory ?? "").trim()
        : false) ||
      imagesChanged
    );
  })();

  const hasCreateChanges = (() => {
    if (isEditing) return false;
    if (initialDraft) {
      const draftDescription =
        initialDraft.description === DEFAULT_DESCRIPTION_PLACEHOLDER
          ? ""
          : (initialDraft.description ?? "");
      const draftImages = (initialDraft.images ?? []).slice(0, MAX_POST_IMAGES);
      const currentImages = type === "found" ? foundImages : lostImages;
      const imagesChanged =
        (type === "found" && foundImagesChanged) ||
        currentImages.length !== draftImages.length ||
        currentImages.some((url, index) => url !== draftImages[index]);

      return (
        type !== initialDraft.type ||
        title.trim() !== initialDraft.title.trim() ||
        color.trim() !== (initialDraft.color ?? "").trim() ||
        dateValue !== (initialDraft.date ?? "") ||
        timeValue !== (initialDraft.time ?? "") ||
        building.trim() !== (initialDraft.building ?? "").trim() ||
        location.trim() !== (initialDraft.location ?? "").trim() ||
        description.trim() !== draftDescription.trim() ||
        importantDetails.trim() !==
          (initialDraft.importantDetails ?? "").trim() ||
        category !== (initialDraft.category ?? "") ||
        (isOtherCategory(category)
          ? customCategory.trim() !== (initialDraft.customCategory ?? "").trim()
          : false) ||
        imagesChanged
      );
    }

    return (
      title.trim() !== "" ||
      color.trim() !== "" ||
      dateValue !== "" ||
      timeValue !== "" ||
      building.trim() !== "" ||
      location.trim() !== "" ||
      description.trim() !== "" ||
      importantDetails.trim() !== "" ||
      category !== "" ||
      customCategory.trim() !== "" ||
      foundImages.length > 0 ||
      lostImages.length > 0 ||
      (postedAsStaff &&
        (ownerSchoolIdInput.trim() !== "" ||
          walkInOwnerName.trim() !== "" ||
          walkInOwnerContact.trim() !== ""))
    );
  })();

  const isFormDirty = isEditing ? hasEditChanges : hasCreateChanges;

  const isSubmitDisabled =
    isSubmitting || !isFormComplete || (isEditing && !hasEditChanges);

  useEffect(() => {
    onDirtyChange?.(isFormDirty);
  }, [isFormDirty, onDirtyChange]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    if (isEditing && !hasEditChanges) return;

    const errors = validateFields();
    const photoMissing = type === "found" && foundImages.length === 0;
    setFieldErrors(errors);
    setPhotoRequiredError(photoMissing);

    if (Object.keys(errors).length > 0 || photoMissing) {
      toast.error("Please fix the highlighted fields before publishing.");
      const firstInvalidField = Object.keys(errors)[0];
      if (firstInvalidField) {
        document.getElementById(firstInvalidField)?.focus();
      }
      return;
    }

    if (!category) return; // validateFields already flagged this; narrows the type.

    const submitAsync = async () => {
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      try {
        // Resolve the category before uploading anything, so a failed lookup
        // can never leave an orphaned Drive image with no published post.
        // Validation already ensured category is a chosen option id.
        let categoryId = categoryMap?.get(category);
        if (!categoryId) {
          try {
            categoryId = await getCategoryUuid(category);
          } catch {
            // The check below surfaces the fallback error.
          }
        }
        if (!categoryId) {
          throw new Error(
            "Could not resolve the selected category. Check your connection and try again.",
          );
        }

        let finalImageUrl = "";
        let finalImageUrls: string[] = [];
        let finalBlurredUrls: string[] = [];

        // Upload images if any
        if (type === "found") {
          const uploadedUrls: string[] = [];
          const uploadedBlurred: string[] = [];
          for (const imgUrl of foundImages) {
            const fileForUrl = foundFileMap[imgUrl];
            if (fileForUrl) {
              const uploadRes = await uploadFoundImage(fileForUrl);
              uploadedUrls.push(uploadRes.url);
              uploadedBlurred.push(uploadRes.blurredUrl ?? "");
            } else if (!imgUrl.startsWith("blob:")) {
              uploadedUrls.push(imgUrl);
              // Empty string signals the server to preserve the existing blurred_image_url for this image.
              uploadedBlurred.push("");
            }
          }
          finalImageUrls = uploadedUrls;
          finalImageUrl = uploadedUrls[0] ?? "";
          if (
            uploadedUrls.length > 0 &&
            (isEditing || uploadedBlurred.some(Boolean))
          ) {
            finalBlurredUrls = uploadedBlurred;
          }
        } else {
          // lost item
          const filesToUpload: (File | Blob)[] = [];
          const existingUrls: string[] = [];

          lostImages.forEach((imgUrl) => {
            const fileForUrl = lostFileMap[imgUrl];
            if (fileForUrl) {
              filesToUpload.push(fileForUrl);
            } else if (!imgUrl.startsWith("blob:")) {
              existingUrls.push(imgUrl);
            }
          });

          if (filesToUpload.length > 0) {
            const uploadedUrls = await uploadImages(filesToUpload);
            finalImageUrls = [...existingUrls, ...uploadedUrls];
            finalImageUrl = finalImageUrls[0] ?? "";
          } else {
            finalImageUrls = existingUrls;
            finalImageUrl = existingUrls[0] ?? "";
          }
        }

        if (isEditing && initialItem) {
          const shouldSendImages =
            type === "lost" || foundImagesChanged;
          // PATCH /api/items/:id — server-side update so the edit persists for
          // everyone; omit unchanged found-item images so existing blurred URLs stay intact.
          const updated = await updateItemMutation.mutateAsync({
            id: initialItem.id,
            payload: {
              name: title.trim(),
              description: description.trim() || "No additional description provided.",
              itemDate: dateValue,
              itemTime: timeValue,
              categoryId,
              customCategory: isOtherCategory(category)
                ? customCategory.trim()
                : null,
              color: color.trim() || (null as unknown as string),
              building: building.trim() || (null as unknown as string),
              location: location.trim(),
              importantDetails: importantDetails.trim(),
              ...(shouldSendImages
                ? {
                    images: finalImageUrls.length > 0 ? finalImageUrls : [],
                    ...(type === "found"
                      ? { blurredImages: finalBlurredUrls }
                      : {}),
                  }
                : {}),
            },
          });
          onUpdateItem?.(toClientItem(updated));
          toast.success("Your report was updated.");
          onSubmitted();
          return;
        }

        // Submit to the API and wait for the server-confirmed item before
        // showing a success message or adding anything to the dashboard.
        const created = await createItemMutation.mutateAsync({
          reportType: type,
          name: title.trim(),
          description: description.trim() || "No additional description provided.",
          itemDate: dateValue,
          itemTime: timeValue || undefined,
          categoryId,
          ...(isOtherCategory(category)
            ? { customCategory: customCategory.trim() }
            : {}),
          color: color.trim() || undefined,
          building: building.trim() || undefined,
          location: location.trim() || undefined,
          importantDetails: importantDetails.trim() || undefined,
          image: finalImageUrl || undefined,
          images: finalImageUrls.length > 0 ? finalImageUrls : undefined,
          blurredImages: finalBlurredUrls.length > 0 ? finalBlurredUrls : undefined,
          ...(postedAsStaff ? { postedAsStaff: true } : {}),
          ...(postedAsStaff
            ? ownerLookupState === "found" && matchedOwnerUserId
              ? {
                  ownerMode: "account" as const,
                  ownerUserId: matchedOwnerUserId,
                }
              : {
                  ownerMode: "guest" as const,
                  walkInOwner: {
                    fullName: walkInOwnerName.trim(),
                    schoolId: ownerSchoolIdInput.trim(),
                    contact: walkInOwnerContact.trim(),
                  },
                }
            : {}),
        });

        onAddItem(toClientItem(created));
        toast.success(`Published "${created.name}" to the dashboard.`);
        onSubmitted();
      } catch (err: unknown) {
        console.error("Failed to submit item report:", err);
        toast.error(getPublishErrorMessage(err));
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    };

    void submitAsync();
  };

  return (
    <>
      {/* Type tabs — create only: an existing report cannot switch lost/found */}
      {!isEditing && (
        <div
          role="tablist"
          aria-label="Post type"
          className="mt-5 flex items-center gap-5 border-b border-neutral-100 dark:border-neutral-800"
        >
          {(
            [
              { id: "lost", label: "Lost" },
              { id: "found", label: "Found" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={type === tab.id}
              onClick={() =>
                tab.id === "found"
                  ? handleFoundTabSelect()
                  : handleLostTabSelect()
              }
              className={`relative pb-2.5 text-sm font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 rounded-sm ${
                type === tab.id
                  ? "text-neutral-900 dark:text-neutral-100"
                  : "text-neutral-400 dark:text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"
              }`}
            >
              {tab.label}
              {type === tab.id && (
                <span className="absolute -bottom-px left-0 right-0 h-[2px] rounded-full bg-neutral-900 dark:bg-neutral-100" />
              )}
            </button>
          ))}
        </div>
      )}

      {/* Form: upload left, details right */}
      <form
        onSubmit={handleSubmit}
        onChange={handleFieldChange}
        onBlur={handleFieldBlur}
        noValidate
        className="mt-6 grid grid-cols-1 items-start gap-8 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-10"
      >
        {/* Left: photo — live camera for found items, file upload for lost */}
        <div className="min-w-0 lg:sticky lg:top-24">
          <span className={labelClass}>
            Photos
            {type === "found" && (
              <>
                {" "}
                <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </>
            )}
          </span>
          {type === "found" ? (
            isMobileView ? (
              <>
                <input
                  ref={mobileCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {postedAsStaff && (
                  <input
                    ref={mobileUploadInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                  />
                )}
                {foundImages.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => mobileCameraInputRef.current?.click()}
                    className={`w-full aspect-[4/3] rounded-xl overflow-hidden bg-white dark:bg-neutral-900 border border-dashed flex flex-col items-center justify-center gap-2 p-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 cursor-pointer ${
                      photoRequiredError
                        ? "border-[#E5192D]"
                        : "border-neutral-300 dark:border-neutral-700 hover:border-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                    }`}
                  >
                    <Camera
                      className="h-6 w-6 text-neutral-400 dark:text-neutral-500"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      Take a photo
                    </span>
                    <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                      Opens your camera (up to {MAX_POST_IMAGES} photos)
                    </span>
                  </button>
                ) : (
                  <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3">
                    <div className="grid grid-cols-2 gap-2">
                      {foundImages.map((preview, index) => (
                        <div
                          key={preview}
                          className="relative aspect-square overflow-hidden rounded-lg bg-neutral-100 dark:bg-neutral-800"
                        >
                          <img
                            src={preview}
                            alt={`Captured photo ${index + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveFoundImage(preview)}
                            aria-label={`Remove photo ${index + 1}`}
                            className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 dark:bg-neutral-900/95 text-neutral-600 dark:text-neutral-400 shadow-sm transition-colors hover:bg-white hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                      {foundImages.length < MAX_POST_IMAGES && (
                        <button
                          type="button"
                          onClick={() => mobileCameraInputRef.current?.click()}
                          className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 px-3 text-center transition-colors hover:border-neutral-400 dark:hover:border-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-400 cursor-pointer"
                        >
                          <Camera
                            className="h-5 w-5 text-neutral-400"
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                            Take photo
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {foundImages.length}/{MAX_POST_IMAGES} photos taken
                  </p>
                  {postedAsStaff && foundImages.length < MAX_POST_IMAGES && (
                    <button
                      type="button"
                      onClick={() => mobileUploadInputRef.current?.click()}
                      className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      Upload photo
                    </button>
                  )}
                </div>
              </>
            ) : (
            <>
              {foundImages.length < MAX_POST_IMAGES ? (
                <>
                  <div
                    className={`relative aspect-[4/5] w-full overflow-hidden rounded-xl border bg-neutral-950 ${
                      photoRequiredError && foundImages.length === 0
                        ? "border-[#E5192D] ring-2 ring-[#E5192D]/30"
                        : "border-neutral-200 dark:border-neutral-800"
                    }`}
                  >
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
                        className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-xs font-medium text-white"
                      >
                        <Camera
                          className="h-6 w-6"
                          aria-hidden="true"
                        />
                        Starting camera…
                      </div>
                    )}
                    {cameraState === "error" && (
                      <div
                        role="alert"
                        className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-xs text-white"
                      >
                        <CameraOff
                          className="h-6 w-6 text-neutral-300"
                          aria-hidden="true"
                        />
                        <p>{cameraError}</p>
                      </div>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {foundImages.length}/{MAX_POST_IMAGES} photos taken
                    </span>
                    <div className="flex items-center gap-2">
                      {postedAsStaff && (
                        <>
                          <input
                            ref={mobileCameraInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleFileChange}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => mobileCameraInputRef.current?.click()}
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                          >
                            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                            Upload photo
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={handleTakePhoto}
                        disabled={cameraState !== "ready"}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-neutral-900 px-3.5 text-xs font-bold text-white transition-colors hover:bg-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-500 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200 dark:disabled:bg-neutral-800 dark:disabled:text-neutral-500 cursor-pointer"
                      >
                        <Camera className="h-4 w-4" aria-hidden="true" />
                        {foundImages.length === 0 ? "Take photo" : "Take another"}
                      </button>
                    </div>
                  </div>
                  {foundImages.length > 0 && (
                    <div className="mt-3 grid grid-cols-4 gap-2">
                      {foundImages.map((preview, index) => (
                        <div
                          key={preview}
                          className="relative aspect-square overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-950"
                        >
                          <img
                            src={preview}
                            alt={`Captured photo ${index + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveFoundImage(preview)}
                            aria-label={`Remove photo ${index + 1}`}
                            className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/95 dark:bg-neutral-900/95 text-neutral-600 dark:text-neutral-400 shadow-sm transition-colors hover:bg-white hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    {foundImages.map((preview, index) => (
                      <div
                        key={preview}
                        className="relative aspect-square overflow-hidden rounded-lg bg-neutral-950"
                      >
                        <img
                          src={preview}
                          alt={`Captured photo ${index + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveFoundImage(preview)}
                          aria-label={`Remove photo ${index + 1}`}
                          className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 dark:bg-neutral-900/95 text-neutral-600 dark:text-neutral-400 shadow-sm transition-colors hover:bg-white hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-center text-[11px] text-neutral-500 dark:text-neutral-400">
                    {foundImages.length}/{MAX_POST_IMAGES} photos taken (remove one to take another)
                  </p>
                </div>
              )}
            </>
            )
          ) : (
          <>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleLostFileChange}
            className="hidden"
          />
          {lostImages.length === 0 ? (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex aspect-[4/3] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 bg-white p-4 text-center transition-colors hover:border-neutral-400 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-neutral-500 dark:hover:bg-neutral-800 lg:aspect-square"
              >
                <ImagePlus
                  className="h-6 w-6 text-neutral-400 dark:text-neutral-500"
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Add photo
                </span>
                <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                  Up to {MAX_POST_IMAGES} photos (optional)
                </span>
              </button>
              <p className="mt-2 text-center text-[11px] text-neutral-500 dark:text-neutral-400">
                {lostImages.length}/{MAX_POST_IMAGES} selected
              </p>
            </>
          ) : (
            <div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="grid grid-cols-2 gap-2">
                {lostImages.map((preview, index) => (
                  <div
                    key={preview}
                    className="relative aspect-square overflow-hidden rounded-lg bg-neutral-100 dark:bg-neutral-800"
                  >
                    <img
                      src={preview}
                      alt={`Lost item photo ${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveLostImage(preview)}
                      aria-label={`Remove photo ${index + 1}`}
                      className="absolute right-1 top-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/95 dark:bg-neutral-900/95 text-neutral-600 dark:text-neutral-400 shadow-sm transition-colors hover:bg-white hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                {lostImages.length < MAX_POST_IMAGES && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-300 px-3 text-center transition-colors hover:border-neutral-400 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500 dark:hover:bg-neutral-800"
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
              <p className="mt-2 text-center text-[11px] text-neutral-500 dark:text-neutral-400">
                {lostImages.length}/{MAX_POST_IMAGES} selected
              </p>
            </div>
          )}
          </>
          )}
          {type === "found" && photoRequiredError && (
            <p
              id="report-photo-error"
              role="alert"
              className="mt-2 text-[11px] font-medium text-[#E5192D] dark:text-red-400"
            >
              Add a photo of the found item.
            </p>
          )}
        </div>

        {/* Right: details */}
        <div className="min-w-0 space-y-4">
          {postedAsStaff && !isEditing && (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 space-y-3 dark:border-neutral-800 dark:bg-neutral-900/60">
              <div>
                <label htmlFor="report-owner-school-id" className={labelClass}>
                  {type === "found" ? "Finder's School ID" : "Owner's School ID"}{" "}
                  <span className="text-[#E5192D]" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id="report-owner-school-id"
                  name="ownerSchoolId"
                  type="text"
                  maxLength={30}
                  value={ownerSchoolIdInput}
                  onChange={(e) => {
                    const next = e.target.value;
                    setOwnerSchoolIdInput(next);
                    setMatchedOwnerUserId(null);
                    setWalkInOwnerName("");
                    setWalkInOwnerContact("");
                    setTouchedFields((prev) => {
                      if (
                        !prev["report-walkin-owner-name"] &&
                        !prev["report-walkin-owner-contact"]
                      ) {
                        return prev;
                      }
                      const copy = { ...prev };
                      delete copy["report-walkin-owner-name"];
                      delete copy["report-walkin-owner-contact"];
                      return copy;
                    });
                    if (next.trim().length < MIN_SCHOOL_ID_LENGTH) {
                      setOwnerLookupState("idle");
                    } else {
                      setOwnerLookupState("checking");
                    }
                    setFieldErrors((prev) => {
                      if (
                        !prev["report-owner-school-id"] &&
                        !prev["report-walkin-owner-name"] &&
                        !prev["report-walkin-owner-contact"]
                      ) {
                        return prev;
                      }
                      const copy = { ...prev };
                      delete copy["report-owner-school-id"];
                      delete copy["report-walkin-owner-name"];
                      delete copy["report-walkin-owner-contact"];
                      return copy;
                    });
                  }}
                  placeholder="e.g. 2025-00492"
                  className={inputClass}
                  {...errorProps("report-owner-school-id")}
                />
                {ownerSchoolIdInput.trim().length > 0 &&
                  ownerSchoolIdInput.trim().length < MIN_SCHOOL_ID_LENGTH && (
                    <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      School ID must be at least {MIN_SCHOOL_ID_LENGTH} characters.
                    </p>
                  )}
                {ownerLookupState === "checking" && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    Checking School ID…
                  </p>
                )}
                {ownerLookupState === "error" && (
                  <div
                    role="alert"
                    className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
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
                        setOwnerLookupState("checking");
                        setOwnerLookupRetryKey((k) => k + 1);
                      }}
                      className="shrink-0 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 dark:border-red-500/40 dark:bg-neutral-900 dark:text-red-300 dark:hover:bg-red-500/20"
                    >
                      Retry
                    </button>
                  </div>
                )}
                {ownerLookupState === "found" && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    Registered School User found — post will be linked to their
                    account
                  </p>
                )}
                {ownerLookupState === "not_found" && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                    <AlertCircle
                      className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    No registered account found — enter the{" "}
                    {type === "found" ? "finder's" : "owner's"} details below
                  </p>
                )}
                {ownerLookupState !== "error" &&
                  ownerSchoolIdInput.trim().length === 0 && (
                    <FieldError
                      fieldId="report-owner-school-id"
                      message={visibleFieldError("report-owner-school-id")}
                    />
                  )}
              </div>

              {ownerLookupState === "not_found" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="report-walkin-owner-name"
                      className={labelClass}
                    >
                      Full name{" "}
                      <span className="text-[#E5192D]" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <input
                      id="report-walkin-owner-name"
                      name="walkInOwnerName"
                      type="text"
                      maxLength={100}
                      value={walkInOwnerName}
                      onChange={(e) => setWalkInOwnerName(e.target.value)}
                      placeholder="e.g. Juan Dela Cruz"
                      className={inputClass}
                      {...errorProps("report-walkin-owner-name")}
                    />
                    <FieldError
                      fieldId="report-walkin-owner-name"
                      message={visibleFieldError("report-walkin-owner-name")}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="report-walkin-owner-contact"
                      className={labelClass}
                    >
                      Email or phone number{" "}
                      <span className="text-[#E5192D]" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <input
                      id="report-walkin-owner-contact"
                      name="walkInOwnerContact"
                      type="text"
                      maxLength={150}
                      value={walkInOwnerContact}
                      onChange={(e) => setWalkInOwnerContact(e.target.value)}
                      placeholder="Enter your email or phone number"
                      className={inputClass}
                      {...errorProps("report-walkin-owner-contact")}
                    />
                    <FieldError
                      fieldId="report-walkin-owner-contact"
                      message={visibleFieldError("report-walkin-owner-contact")}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          <div>
            <label htmlFor="report-title" className={labelClass}>
              What is it? <span className="text-[#E5192D]" aria-hidden="true">*</span>
            </label>
            <input
              id="report-title"
              name="title"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Black backpack, iPhone 13…"
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
              {...errorProps("report-title")}
            />
            <FieldError
              fieldId="report-title"
              message={visibleFieldError("report-title")}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="report-color" className={labelClass}>
                Primary color
              </label>
              <ColorPickerField
                id="report-color"
                value={color}
                onChange={(nextColor) => {
                  setColor(nextColor);
                  setFieldErrors((current) => {
                    if (!current["report-color"]) return current;
                    const next = { ...current };
                    delete next["report-color"];
                    return next;
                  });
                }}
                className={inputClass}
                {...errorProps("report-color")}
              />
              <FieldError
                fieldId="report-color"
                message={visibleFieldError("report-color")}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="report-date" className={labelClass}>
                {type === "lost" ? "Date lost" : "Date found"}{" "}
                <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <DatePickerField
                id="report-date"
                name="reportDate"
                value={dateValue}
                max={localTodayDate()}
                onChange={(nextDate) => {
                  setDateValue(nextDate);
                  setFieldErrors((current) => {
                    if (!current["report-date"] && !current["report-time"]) {
                      return current;
                    }
                    const next = { ...current };
                    delete next["report-date"];
                    delete next["report-time"];
                    return next;
                  });
                }}
                className={inputClass}
                {...errorProps("report-date")}
              />
              <FieldError
                fieldId="report-date"
                message={visibleFieldError("report-date")}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="report-time" className={labelClass}>
                {type === "lost" ? "Approximate time lost" : "Approximate time found"}{" "}
                <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <TimePickerField
                id="report-time"
                name="reportTime"
                value={timeValue}
                maxTime={getMaxTimeForDate(dateValue)}
                onChange={(nextTime) => {
                  setTimeValue(nextTime);
                  setFieldErrors((current) => {
                    if (!current["report-time"]) return current;
                    const next = { ...current };
                    delete next["report-time"];
                    return next;
                  });
                }}
                className={inputClass}
                {...errorProps("report-time")}
              />
              <FieldError
                fieldId="report-time"
                message={visibleFieldError("report-time")}
              />
            </div>
            <div className="min-w-0">
                <label htmlFor="report-building" className={labelClass}>
                  Building
                </label>
                <SelectDropdown
                  id="report-building"
                  value={building}
                  onChange={setBuilding}
                  options={buildingOptions.map((buildingOption) => ({
                    value: buildingOption,
                    label: buildingOption,
                  }))}
                  placeholder="Select a building"
                  allowEmpty
                  className={inputClass}
                  {...errorProps("report-building")}
                />
                <FieldError
                  fieldId="report-building"
                  message={visibleFieldError("report-building")}
                />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor="report-location" className={labelClass}>
                  {type === "lost" ? "Location lost" : "Location found"}{" "}
                  <span className="text-[#E5192D]" aria-hidden="true">*</span>
                </label>
                <input
                  id="report-location"
                  name="location"
                  type="text"
                  required
                  maxLength={500}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={
                    postedAsStaff
                      ? "e.g. 2nd floor study area, near Room 204"
                      : type === "lost"
                        ? "Where do you think you lost it?"
                        : "Where did you find it?"
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                  {...errorProps("report-location")}
                />
                <FieldError
                  fieldId="report-location"
                  message={visibleFieldError("report-location")}
                />
              </div>
            <div className="min-w-0">
              <label htmlFor="report-category" className={labelClass}>
                Category <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <SelectDropdown
                id="report-category"
                value={category}
                onChange={(val) => {
                  const nextCategory = val as Item["category"] | "";
                  setCategory(nextCategory);
                  if (!isOtherCategory(nextCategory)) {
                    setFieldErrors((prev) => {
                      if (!prev["report-custom-category"]) return prev;
                      const next = { ...prev };
                      delete next["report-custom-category"];
                      return next;
                    });
                  }
                }}
                options={categoryOptions.map((categoryOption) => ({
                  value: categoryOption.id,
                  label: categoryOption.label,
                }))}
                placeholder="Select category"
                className={inputClass}
                {...errorProps("report-category")}
              />
              <FieldError
                fieldId="report-category"
                message={visibleFieldError("report-category")}
              />
            </div>
          </div>

          {isOtherCategory(category) && (
            <div>
              <label htmlFor="report-custom-category" className={labelClass}>
                Specify category{" "}
                <span className="text-[#E5192D]" aria-hidden="true">*</span>
              </label>
              <input
                id="report-custom-category"
                name="customCategory"
                type="text"
                required
                maxLength={80}
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="e.g., Helmet, Camera, Musical Instrument…"
                autoComplete="off"
                className={inputClass}
                {...errorProps("report-custom-category")}
              />
              <FieldError
                fieldId="report-custom-category"
                message={visibleFieldError("report-custom-category")}
              />
            </div>
          )}

          <div>
            <label htmlFor="report-description" className={labelClass}>
              Description
            </label>
            <textarea
              id="report-description"
              name="description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the item's appearance"
              className="w-full p-3.5 text-sm bg-white border border-neutral-200 dark:bg-neutral-900 dark:border-neutral-700 rounded-xl text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-neutral-400 dark:focus:border-neutral-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-200 dark:focus-visible:ring-neutral-700 aria-[invalid=true]:border-[#E5192D] aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-[#E5192D]/30 transition-colors resize-none"
              {...errorProps("report-description")}
            />
            <FieldError
              fieldId="report-description"
              message={visibleFieldError("report-description")}
            />
          </div>

          <div>
            <label htmlFor="report-important-details" className={labelClass}>
              Important details <span className="text-[#E5192D]" aria-hidden="true">*</span>
            </label>
            <textarea
              id="report-important-details"
              name="importantDetails"
              rows={3}
              required
              maxLength={2000}
              value={importantDetails}
              onChange={(e) => setImportantDetails(e.target.value)}
              placeholder="Unique mark only the owner would know…"
              className="w-full p-3.5 text-sm bg-white border border-neutral-200 dark:bg-neutral-900 dark:border-neutral-700 rounded-xl text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-neutral-400 dark:focus:border-neutral-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-200 dark:focus-visible:ring-neutral-700 aria-[invalid=true]:border-[#E5192D] aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-[#E5192D]/30 transition-colors resize-none"
              {...errorProps("report-important-details")}
            />
            <FieldError
              fieldId="report-important-details"
              message={visibleFieldError("report-important-details")}
            />
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              Private — used only to verify ownership.
            </p>
          </div>

          <div className="flex justify-end border-t border-neutral-100 pt-4 dark:border-neutral-800">
            <button
              type="submit"
              disabled={isSubmitDisabled}
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E5192D] px-6 text-sm font-bold text-white transition-colors hover:bg-[#c91424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-44"
            >
              {isSubmitting ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>{isEditing ? "Saving…" : "Publishing"}</span>
                </>
              ) : (
                isEditing ? "Save changes" : "Publish report"
              )}
            </button>
          </div>
        </div>
      </form>
    </>
  );
};
