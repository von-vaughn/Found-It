import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  checkSchoolUserBySchoolId,
  type SchoolUserLookupMatch,
} from "@/services/claimService";
import { useCreateWalkInClaim } from "@/hooks/useClaims";

interface WalkInClaimModalProps {
  open: boolean;
  itemId: string;
  itemTitle: string;
  onClose: () => void;
  onSuccess: () => void;
}

type LookupState = "idle" | "checking" | "found" | "not_found" | "error";
const MIN_SCHOOL_ID_LENGTH = 5;

export function WalkInClaimModal({
  open,
  itemId,
  itemTitle,
  onClose,
  onSuccess,
}: WalkInClaimModalProps) {
  const [schoolId, setSchoolId] = useState("");
  const [lookupState, setLookupState] = useState<LookupState>("idle");
  const [lookupRetryKey, setLookupRetryKey] = useState(0);
  const [matchedUser, setMatchedUser] = useState<SchoolUserLookupMatch | null>(
    null,
  );
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [error, setError] = useState("");

  const dialogRef = useRef<HTMLDialogElement>(null);
  const createWalkInClaim = useCreateWalkInClaim();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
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
  }, [open, schoolId, lookupRetryKey]);

  if (!open) return null;

  const trimmedSchoolId = schoolId.trim();
  const trimmedFirstName = firstName.trim();
  const trimmedLastName = lastName.trim();
  const canSubmit =
    !createWalkInClaim.isPending &&
    trimmedSchoolId.length >= MIN_SCHOOL_ID_LENGTH &&
    ((lookupState === "found" && Boolean(matchedUser)) ||
      (lookupState === "not_found" &&
        trimmedFirstName.length > 0 &&
        trimmedLastName.length > 0));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");

    if (trimmedSchoolId.length < MIN_SCHOOL_ID_LENGTH) {
      setError(`School ID must be at least ${MIN_SCHOOL_ID_LENGTH} characters.`);
      return;
    }

    if (lookupState === "found" && matchedUser) {
      try {
        await createWalkInClaim.mutateAsync({
          itemId,
          mode: "account",
          userId: matchedUser.id,
        });
        toast.success("Walk-in claim recorded and item marked as claimed.");
        onSuccess();
      } catch (err) {
        const msg = (err as { response?: { data?: { message?: string } } })
          ?.response?.data?.message;
        setError(msg || "Could not record walk-in claim. Please try again.");
      }
      return;
    }

    if (lookupState !== "not_found") {
      setError("Please wait while we verify the School ID.");
      return;
    }

    if (!trimmedFirstName || !trimmedLastName) {
      setError("Enter the claimant's first name and last name.");
      return;
    }

    const fullName = `${trimmedFirstName} ${trimmedLastName}`;
    try {
      await createWalkInClaim.mutateAsync({
        itemId,
        mode: "guest",
        fullName,
        schoolId: trimmedSchoolId,
      });
      toast.success(`Item marked as claimed by ${fullName}.`);
      onSuccess();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setError(msg || "Could not record walk-in claim. Please try again.");
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby="walkin-claim-title"
      onCancel={(event) => {
        if (createWalkInClaim.isPending) {
          event.preventDefault();
          return;
        }
        onClose();
      }}
      onClose={onClose}
      onClick={(event) => {
        if (
          event.target === event.currentTarget &&
          !createWalkInClaim.isPending
        ) {
          onClose();
        }
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-0 text-neutral-900 shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="walkin-claim-title"
              className="text-lg font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100"
            >
              Walk-in claim
            </h2>
            <p className="mt-1 truncate text-xs text-neutral-500 dark:text-neutral-400">
              Release &ldquo;{itemTitle}&rdquo; directly at the OSA desk.
            </p>
          </div>
          <button
            type="button"
            disabled={createWalkInClaim.isPending}
            onClick={onClose}
            aria-label="Close walk-in claim modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-3">
            <div>
              <label
                htmlFor="walkin-claim-school-id"
                className="block text-xs font-semibold text-neutral-800 dark:text-neutral-200"
              >
                School ID <span className="text-[#E5192D]">*</span>
              </label>
              <input
                id="walkin-claim-school-id"
                type="text"
                autoComplete="off"
                maxLength={30}
                value={schoolId}
                onChange={(event) => {
                  const next = event.target.value;
                  setSchoolId(next);
                  setMatchedUser(null);
                  setFirstName("");
                  setLastName("");
                  setLookupState(
                    next.trim().length >= MIN_SCHOOL_ID_LENGTH
                      ? "checking"
                      : "idle",
                  );
                  setError("");
                }}
                placeholder="Enter student School ID (e.g., 2022-00412)"
                className="mt-1 h-10 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-neutral-800"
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
                className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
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
                  className="shrink-0 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 dark:border-red-500/40 dark:bg-neutral-900 dark:text-red-300 dark:hover:bg-red-500/20"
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
                    {matchedUser.schoolId || trimmedSchoolId}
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
                    claimant&apos;s name below to continue.
                  </span>
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="walkin-claim-first-name"
                      className="block text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                    >
                      First name <span className="text-[#E5192D]">*</span>
                    </label>
                    <input
                      id="walkin-claim-first-name"
                      type="text"
                      required
                      maxLength={60}
                      value={firstName}
                      onChange={(event) => {
                        setFirstName(event.target.value);
                        setError("");
                      }}
                      placeholder="e.g., Juan"
                      className="mt-1 h-10 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-neutral-800"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="walkin-claim-last-name"
                      className="block text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                    >
                      Last name <span className="text-[#E5192D]">*</span>
                    </label>
                    <input
                      id="walkin-claim-last-name"
                      type="text"
                      required
                      maxLength={60}
                      value={lastName}
                      onChange={(event) => {
                        setLastName(event.target.value);
                        setError("");
                      }}
                      placeholder="e.g., Dela Cruz"
                      className="mt-1 h-10 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-neutral-800"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-[#E5192D] dark:text-red-400"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={createWalkInClaim.isPending}
              onClick={onClose}
              className="h-10 rounded-xl border border-neutral-200 px-4 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {createWalkInClaim.isPending
                ? "Recording…"
                : "Confirm & mark claimed"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
