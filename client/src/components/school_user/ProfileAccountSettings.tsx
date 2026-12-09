import React, { useMemo, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useAuth } from "@/context/useAuth";
import type { SafeAuthUser } from "@/lib/api";

const NAME_PART_MAX = 50;
const PASSWORD_MIN_LENGTH = 8;

interface ParsedNameFields {
  firstName: string;
  middleInitial: string;
  lastName: string;
}

function parseUserNameFields(user: SafeAuthUser | null): ParsedNameFields {
  if (!user) {
    return { firstName: "", middleInitial: "", lastName: "" };
  }
  const rawFirst = user.firstName?.trim() ?? "";
  const rawLast = user.lastName?.trim() ?? "";

  if (rawFirst || rawLast) {
    const middleMatch = /^(.*\S)\s+([A-Za-z])\.?$/.exec(rawFirst);
    if (middleMatch) {
      return {
        firstName: middleMatch[1],
        middleInitial: middleMatch[2].toUpperCase(),
        lastName: rawLast,
      };
    }
    return { firstName: rawFirst, middleInitial: "", lastName: rawLast };
  }

  const parts = (user.name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { firstName: "", middleInitial: "", lastName: "" };
  }
  if (parts.length === 1) {
    return { firstName: parts[0], middleInitial: "", lastName: "" };
  }
  return {
    firstName: parts[0],
    middleInitial: "",
    lastName: parts.slice(1).join(" "),
  };
}

const inputBaseClass =
  "w-full h-11 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-3.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 transition-colors focus:border-neutral-400 dark:focus:border-neutral-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]/30";

export const ProfileAccountSettings: React.FC = () => {
  const { user, updateProfile, changePassword } = useAuth();
  const initialName = useMemo(() => parseUserNameFields(user), [user]);

  const [firstName, setFirstName] = useState(initialName.firstName);
  const [middleInitial, setMiddleInitial] = useState(initialName.middleInitial);
  const [lastName, setLastName] = useState(initialName.lastName);
  const initialNameKey = `${initialName.firstName}\0${initialName.middleInitial}\0${initialName.lastName}`;
  const [syncedNameKey, setSyncedNameKey] = useState(initialNameKey);
  if (initialNameKey !== syncedNameKey) {
    setSyncedNameKey(initialNameKey);
    setFirstName(initialName.firstName);
    setMiddleInitial(initialName.middleInitial);
    setLastName(initialName.lastName);
  }
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSaving, setNameSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);

  const trimmedFirst = firstName.trim();
  const trimmedMiddle = middleInitial.trim().toUpperCase();
  const trimmedLast = lastName.trim();
  const isNameChanged =
    trimmedFirst !== initialName.firstName ||
    trimmedMiddle !== initialName.middleInitial ||
    trimmedLast !== initialName.lastName;

  const handleSaveName = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNameError(null);

    if (!trimmedFirst) {
      setNameError("First name is required.");
      return;
    }
    if (!trimmedLast) {
      setNameError("Last name is required.");
      return;
    }
    if (trimmedMiddle && !/^[A-Za-z]$/.test(trimmedMiddle)) {
      setNameError("Middle initial must be a single letter.");
      return;
    }
    const combinedFirst = trimmedMiddle
      ? `${trimmedFirst} ${trimmedMiddle}.`
      : trimmedFirst;
    if (combinedFirst.length > NAME_PART_MAX) {
      setNameError(
        `First name with middle initial must be at most ${NAME_PART_MAX} characters.`,
      );
      return;
    }
    if (trimmedLast.length > NAME_PART_MAX) {
      setNameError(`Last name must be at most ${NAME_PART_MAX} characters.`);
      return;
    }

    setNameSaving(true);
    try {
      const result = await updateProfile({
        firstName: trimmedFirst,
        ...(trimmedMiddle ? { middleInitial: trimmedMiddle } : {}),
        lastName: trimmedLast,
      });
      if (!result.success) {
        setNameError(result.message ?? "Could not update your name.");
      }
    } finally {
      setNameSaving(false);
    }
  };

  const handleChangePassword = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword) {
      setPasswordError("Current password is required.");
      return;
    }
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setPasswordError(
        `New password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
      );
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setPasswordError("New password cannot exceed 72 bytes.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError(
        "New password must be different from your current password.",
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    setPasswordSaving(true);
    try {
      const result = await changePassword({
        currentPassword,
        newPassword,
      });
      if (!result.success) {
        setPasswordError(result.message ?? "Could not change your password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Your password has been updated.");
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <div className="mt-8 max-w-2xl divide-y divide-neutral-200/80 dark:divide-neutral-800">
      {/* Personal Information (Name Only) */}
      <section aria-labelledby="profile-personal-info-heading" className="pb-9">
        <h3
          id="profile-personal-info-heading"
          className="text-base font-bold text-neutral-900 dark:text-neutral-100"
        >
          Personal information
        </h3>

        <form onSubmit={handleSaveName} noValidate className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_96px_minmax(0,1fr)]">
            <div>
              <label
                htmlFor="profile-first-name"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                First name{" "}
                <span className="text-[#E5192D]" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="profile-first-name"
                name="firstName"
                type="text"
                autoComplete="given-name"
                maxLength={NAME_PART_MAX}
                value={firstName}
                onChange={(event) => {
                  setFirstName(event.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="First name"
                className={inputBaseClass}
              />
            </div>

            <div>
              <label
                htmlFor="profile-middle-initial"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                M.I.
              </label>
              <input
                id="profile-middle-initial"
                name="middleInitial"
                type="text"
                maxLength={1}
                value={middleInitial}
                onChange={(event) => {
                  const cleaned = event.target.value
                    .replace(/[^A-Za-z]/g, "")
                    .slice(0, 1)
                    .toUpperCase();
                  setMiddleInitial(cleaned);
                  if (nameError) setNameError(null);
                }}
                placeholder="Opt."
                aria-label="Middle initial (optional)"
                className={`${inputBaseClass} text-center uppercase`}
              />
            </div>

            <div>
              <label
                htmlFor="profile-last-name"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Last name{" "}
                <span className="text-[#E5192D]" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="profile-last-name"
                name="lastName"
                type="text"
                autoComplete="family-name"
                maxLength={NAME_PART_MAX}
                value={lastName}
                onChange={(event) => {
                  setLastName(event.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="Last name"
                className={inputBaseClass}
              />
            </div>
          </div>

          {nameError && (
            <p
              role="alert"
              className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#E5192D] dark:bg-red-950/30 dark:text-red-400"
            >
              {nameError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {isNameChanged && (
              <button
                type="button"
                disabled={nameSaving}
                onClick={() => {
                  setFirstName(initialName.firstName);
                  setMiddleInitial(initialName.middleInitial);
                  setLastName(initialName.lastName);
                  setNameError(null);
                }}
                className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-neutral-200 px-4 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                Reset
              </button>
            )}
            <button
              type="submit"
              disabled={nameSaving || !isNameChanged}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E5192D] px-5 text-xs font-bold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 dark:focus-visible:ring-offset-neutral-900"
            >
              {nameSaving && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              {nameSaving ? "Saving…" : "Save name"}
            </button>
          </div>
        </form>
      </section>

      {/* Change Password */}
      <section aria-labelledby="profile-password-heading" className="pt-9">
        <h3
          id="profile-password-heading"
          className="text-base font-bold text-neutral-900 dark:text-neutral-100"
        >
          Change password
        </h3>

        <form
          onSubmit={handleChangePassword}
          noValidate
          className="mt-5 space-y-4"
        >
          <div>
            <label
              htmlFor="profile-current-password"
              className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
            >
              Current password{" "}
              <span className="text-[#E5192D]" aria-hidden="true">
                *
              </span>
            </label>
            <div className="relative">
              <input
                id="profile-current-password"
                name="currentPassword"
                type={showCurrentPassword ? "text" : "password"}
                autoComplete="current-password"
                maxLength={72}
                value={currentPassword}
                onChange={(event) => {
                  setCurrentPassword(event.target.value);
                  if (passwordError) setPasswordError(null);
                  if (passwordSuccess) setPasswordSuccess(null);
                }}
                placeholder="Enter your current password"
                className={`${inputBaseClass} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((v) => !v)}
                aria-label={
                  showCurrentPassword
                    ? "Hide current password"
                    : "Show current password"
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-neutral-400 transition-colors hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:hover:text-neutral-200"
              >
                {showCurrentPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-new-password"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                New password{" "}
                <span className="text-[#E5192D]" aria-hidden="true">
                  *
                </span>
              </label>
              <div className="relative">
                <input
                  id="profile-new-password"
                  name="newPassword"
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  maxLength={72}
                  value={newPassword}
                  onChange={(event) => {
                    setNewPassword(event.target.value);
                    if (passwordError) setPasswordError(null);
                    if (passwordSuccess) setPasswordSuccess(null);
                  }}
                  placeholder="At least 8 characters"
                  className={`${inputBaseClass} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={
                    showNewPassword ? "Hide new password" : "Show new password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-neutral-400 transition-colors hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:hover:text-neutral-200"
                >
                  {showNewPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-confirm-password"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Confirm new password{" "}
                <span className="text-[#E5192D]" aria-hidden="true">
                  *
                </span>
              </label>
              <div className="relative">
                <input
                  id="profile-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  maxLength={72}
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    if (passwordError) setPasswordError(null);
                    if (passwordSuccess) setPasswordSuccess(null);
                  }}
                  placeholder="Re-enter new password"
                  className={`${inputBaseClass} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-neutral-400 transition-colors hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:hover:text-neutral-200"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {passwordError && (
            <p
              role="alert"
              className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#E5192D] dark:bg-red-950/30 dark:text-red-400"
            >
              {passwordError}
            </p>
          )}

          {passwordSuccess && (
            <p
              role="status"
              className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"
            >
              {passwordSuccess}
            </p>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={
                passwordSaving ||
                !currentPassword ||
                !newPassword ||
                !confirmPassword
              }
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E5192D] px-5 text-xs font-bold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 dark:focus-visible:ring-offset-neutral-900"
            >
              {passwordSaving && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              {passwordSaving ? "Updating…" : "Update password"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
