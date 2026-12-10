import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { Download, MoreVertical, RotateCcw, Upload } from "lucide-react";
import toast from "react-hot-toast";
import { localTodayDate } from "@/lib/date";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { mapInfinitePages } from "@/lib/queryCache";
import { Panel, PanelSearchInput } from "@/components/admin/Panel";
import { ReviewPager } from "@/components/admin/ReviewLayout";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { SuspendUserModal } from "@/components/admin/SuspendUserModal";
import type { AdminUser, AdminUserRole } from "@/components/admin/types";
import { useAuth } from "@/context/useAuth";
import {
  listAdminUsersPage,
  syncSchoolIdsCsv,
  updateAdminUserRole,
  updateAdminUserStatus,
  updateAdminUserSuspension,
  type SuspendAdminUserPayload,
} from "@/services/adminUserService";
import { itemKeys } from "@/hooks/useItems";
import { claimKeys } from "@/hooks/useClaims";
import { returnKeys } from "@/hooks/useReturns";
import { roleLabel } from "./AdminAccountsManager";

const PAGE_SIZE = 10;
const FETCH_PAGE_SIZE = 200;
const ADMIN_USERS_QUERY_KEY = ["admin-users"] as const;

type RoleFilter = "all" | "school_user" | "staff";
const STATUS_FILTERS = [
  "All statuses",
  "Active",
  "Suspended",
  "Deactivated",
] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

function initialStatusFromParam(rawStatus: string | null): StatusFilter {
  if (rawStatus && (STATUS_FILTERS as readonly string[]).includes(rawStatus)) {
    return rawStatus as StatusFilter;
  }
  return "All statuses";
}

function isUserSuspended(user: AdminUser): boolean {
  return (
    Boolean(user.suspendedUntil) &&
    new Date(user.suspendedUntil!).getTime() > Date.now()
  );
}

function getUserStatusLabel(user: AdminUser): "Active" | "Suspended" | "Deactivated" {
  if (!user.isActive) return "Deactivated";
  if (isUserSuspended(user)) return "Suspended";
  return "Active";
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function initialRoleFromParam(rawTab: string | null, isAdmin: boolean): RoleFilter {
  if (!isAdmin) return "school_user";
  if (rawTab === "school_user") return "school_user";
  if (rawTab === "staff") return "staff";
  return "all";
}

function errorMessage(error: unknown, fallback: string): string {
  const responseMessage = (
    error as { response?: { data?: { message?: string } } }
  )?.response?.data?.message;
  return responseMessage ?? (error instanceof Error ? error.message : fallback);
}

export function UsersPage() {
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === "admin";
  const [searchParams, setSearchParams] = useSearchParams();

  const usersQuery = useInfiniteQuery({
    queryKey: ADMIN_USERS_QUERY_KEY,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      listAdminUsersPage({ limit: FETCH_PAGE_SIZE, offset: pageParam }),
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore
        ? allPages.reduce((sum, page) => sum + page.users.length, 0)
        : undefined,
    staleTime: 30_000,
    retry: 1,
  });

  const {
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = usersQuery;

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
      void fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isFetchNextPageError, isFetchingNextPage]);

  type AdminUsersPage = { users: AdminUser[]; hasMore: boolean };

  const invalidateUserDependents = () => {
    void queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
  };
  const invalidateDeletedOrDeactivatedDependents = () => {
    invalidateUserDependents();
    void queryClient.invalidateQueries({ queryKey: itemKeys.all });
    void queryClient.invalidateQueries({ queryKey: claimKeys.all });
    void queryClient.invalidateQueries({ queryKey: returnKeys.all });
  };

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      updateAdminUserStatus(id, isActive),
    onMutate: async ({ id, isActive }) => {
      await queryClient.cancelQueries({ queryKey: ADMIN_USERS_QUERY_KEY });
      const previous = queryClient.getQueryData<InfiniteData<AdminUsersPage>>(
        ADMIN_USERS_QUERY_KEY,
      );
      queryClient.setQueryData<InfiniteData<AdminUsersPage>>(
        ADMIN_USERS_QUERY_KEY,
        (current) =>
          mapInfinitePages(current, "users", (user) =>
            user.id === id ? { ...user, isActive } : user,
          ),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(ADMIN_USERS_QUERY_KEY, context.previous);
      }
    },
    onSettled: invalidateDeletedOrDeactivatedDependents,
  });
  const updateRoleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: AdminUserRole }) =>
      updateAdminUserRole(id, role),
    onMutate: async ({ id, role }) => {
      await queryClient.cancelQueries({ queryKey: ADMIN_USERS_QUERY_KEY });
      const previous = queryClient.getQueryData<InfiniteData<AdminUsersPage>>(
        ADMIN_USERS_QUERY_KEY,
      );
      queryClient.setQueryData<InfiniteData<AdminUsersPage>>(
        ADMIN_USERS_QUERY_KEY,
        (current) =>
          mapInfinitePages(current, "users", (user) =>
            user.id === id ? { ...user, role } : user,
          ),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(ADMIN_USERS_QUERY_KEY, context.previous);
      }
    },
    onSettled: invalidateUserDependents,
  });
  const suspendUserMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: SuspendAdminUserPayload;
    }) => updateAdminUserSuspension(id, payload),
    onMutate: async ({ id, payload }) => {
      await queryClient.cancelQueries({ queryKey: ADMIN_USERS_QUERY_KEY });
      const previous = queryClient.getQueryData<InfiniteData<AdminUsersPage>>(
        ADMIN_USERS_QUERY_KEY,
      );
      const optimisticUntil = payload.suspended
        ? payload.suspendedUntil ??
          (payload.durationDays
            ? new Date(
                Date.now() + payload.durationDays * 24 * 60 * 60 * 1000,
              ).toISOString()
            : null)
        : null;
      queryClient.setQueryData<InfiniteData<AdminUsersPage>>(
        ADMIN_USERS_QUERY_KEY,
        (current) =>
          mapInfinitePages(current, "users", (user) =>
            user.id === id
              ? {
                  ...user,
                  suspendedUntil: optimisticUntil,
                  suspensionReason: payload.suspended
                    ? payload.reason ?? user.suspensionReason
                    : null,
                }
              : user,
          ),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(ADMIN_USERS_QUERY_KEY, context.previous);
      }
    },
    onSettled: invalidateDeletedOrDeactivatedDependents,
  });

  const [roleFilter, setRoleFilter] = useState<RoleFilter>(() =>
    initialRoleFromParam(searchParams.get("tab"), isAdmin),
  );
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() =>
    initialStatusFromParam(searchParams.get("status")),
  );
  const [currentPage, setCurrentPage] = useState(() => {
    const parsed = Number.parseInt(searchParams.get("page") ?? "1", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  });

  const [pendingUser, setPendingUser] = useState<AdminUser | null>(null);
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    user: AdminUser;
    nextRole: AdminUserRole;
    actionLabel: string;
  } | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<AdminUser | null>(null);
  const [liftSuspendTarget, setLiftSuspendTarget] = useState<AdminUser | null>(null);
  const [pendingCsvFile, setPendingCsvFile] = useState<File | null>(null);
  const [openMenu, setOpenMenu] = useState<{
    userId: string;
    top: number;
    left: number;
    openUpward: boolean;
  } | null>(null);
  const openMenuRef = useRef<HTMLDivElement>(null);
  const openMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [rowHeight, setRowHeight] = useState<number | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        openMenuRef.current?.contains(target) ||
        openMenuTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    const handleReposition = () => setOpenMenu(null);
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [openMenu]);

  const activeRole: RoleFilter = isAdmin ? roleFilter : "school_user";
  const allUsers = useMemo(() => {
    const flattened: AdminUser[] = [];
    const seen = new Set<string>();
    for (const page of usersQuery.data?.pages ?? []) {
      for (const user of page.users) {
        if (user.role === "admin") continue;
        if (!seen.has(user.id)) {
          seen.add(user.id);
          flattened.push(user);
        }
      }
    }
    return flattened;
  }, [usersQuery.data]);

  const schoolUsers = useMemo(
    () => allUsers.filter((u) => u.role === "school_user"),
    [allUsers],
  );
  const staffUsers = useMemo(
    () => allUsers.filter((u) => u.role === "staff"),
    [allUsers],
  );

  const roleUsers =
    activeRole === "all"
      ? allUsers
      : activeRole === "school_user"
        ? schoolUsers
        : staffUsers;

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return roleUsers.filter((user) => {
      if (
        statusFilter !== "All statuses" &&
        getUserStatusLabel(user) !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return [user.name, user.email, user.schoolId ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [query, statusFilter, roleUsers]);

  const pageCount = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const page = Math.min(currentPage, pageCount);
  const pageUsers = filteredUsers.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );

  useEffect(() => {
    const container = tableContainerRef.current;
    if (!container) return;

    const updateRowHeight = () => {
      const headerHeight =
        container.querySelector("thead")?.getBoundingClientRect().height ?? 38;
      const available = container.clientHeight - headerHeight;
      if (available <= 0) return;
      setRowHeight(Math.max(48, Math.floor(available / PAGE_SIZE)));
    };

    updateRowHeight();
    const observer = new ResizeObserver(updateRowHeight);
    observer.observe(container);
    return () => observer.disconnect();
  }, [pageUsers.length]);
  const rangeStart =
    filteredUsers.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, filteredUsers.length);

  useEffect(() => {
    const effectivePage = usersQuery.isPending ? currentPage : page;
    const next = new URLSearchParams(searchParams);
    if (isAdmin && roleFilter !== "all") next.set("tab", roleFilter);
    else next.delete("tab");
    if (query) next.set("q", query);
    else next.delete("q");
    if (statusFilter !== "All statuses") next.set("status", statusFilter);
    else next.delete("status");
    if (effectivePage > 1) next.set("page", String(effectivePage));
    else next.delete("page");
    if (next.toString() === searchParams.toString()) return;
    setSearchParams(next, { replace: true });
  }, [
    currentPage,
    isAdmin,
    page,
    query,
    roleFilter,
    searchParams,
    setSearchParams,
    statusFilter,
    usersQuery.isPending,
  ]);

  const openMenuUser = openMenu
    ? (pageUsers.find((user) => user.id === openMenu.userId) ?? null)
    : null;

  const handleToggleUserMenu = (
    userId: string,
    button: HTMLButtonElement,
  ) => {
    if (openMenu?.userId === userId) {
      setOpenMenu(null);
      openMenuTriggerRef.current = null;
      return;
    }
    const rect = button.getBoundingClientRect();
    const menuWidth = 192;
    const estimatedMenuHeight = 210;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward =
      spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow;
    const top = openUpward
      ? Math.max(8, rect.top - 4)
      : Math.min(window.innerHeight - 8, rect.bottom + 4);
    const left = Math.max(
      8,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8),
    );
    openMenuTriggerRef.current = button;
    setOpenMenu({ userId, top, left, openUpward });
  };

  const handleRoleFilterChange = (nextRole: RoleFilter) => {
    setRoleFilter(nextRole);
    setCurrentPage(1);
    setOpenMenu(null);
    setPendingUser(null);
    setPendingRoleChange(null);
    setSuspendTarget(null);
    setLiftSuspendTarget(null);
  };

  const handleConfirmSuspend = async (payload: {
    durationDays?: number;
    suspendedUntil?: string;
    reason: string;
  }) => {
    if (!suspendTarget) return;
    try {
      await suspendUserMutation.mutateAsync({
        id: suspendTarget.id,
        payload: { suspended: true, ...payload },
      });
      toast.success(`${suspendTarget.name} has been suspended.`);
      setSuspendTarget(null);
    } catch (error) {
      toast.error(errorMessage(error, "We couldn't suspend this account."));
    }
  };

  const confirmLiftSuspension = async () => {
    if (!liftSuspendTarget) return;
    try {
      await suspendUserMutation.mutateAsync({
        id: liftSuspendTarget.id,
        payload: { suspended: false },
      });
      toast.success(`Suspension lifted for ${liftSuspendTarget.name}.`);
      setLiftSuspendTarget(null);
    } catch (error) {
      toast.error(errorMessage(error, "We couldn't lift this suspension."));
    }
  };

  const updateQuery = (value: string) => {
    setQuery(value);
    setCurrentPage(1);
  };

  const hasActiveFilters =
    Boolean(query.trim()) ||
    (isAdmin && roleFilter !== "all") ||
    statusFilter !== "All statuses";

  const handleClearFilters = () => {
    setQuery("");
    if (isAdmin) setRoleFilter("all");
    setStatusFilter("All statuses");
    setCurrentPage(1);
    setOpenMenu(null);
  };

  const confirmStatusChange = async () => {
    if (!pendingUser) return;
    if (
      !usersQuery.hasNextPage &&
      pendingUser.role === "admin" &&
      pendingUser.isActive &&
      allUsers.filter((u) => u.role === "admin" && u.isActive).length <= 1
    ) {
      toast.error("Cannot deactivate the last admin.");
      setPendingUser(null);
      return;
    }
    const activating = !pendingUser.isActive;
    try {
      await updateStatusMutation.mutateAsync({
        id: pendingUser.id,
        isActive: activating,
      });
      toast.success(
        activating
          ? `${pendingUser.name} has been activated.`
          : `${pendingUser.name} has been deactivated.`,
      );
      setPendingUser(null);
    } catch (error) {
      toast.error(errorMessage(error, "We couldn't update this account."));
    }
  };

  const handleChangeRole = async (
    target: AdminUser,
    nextRole: AdminUserRole,
  ) => {
    if (
      !usersQuery.hasNextPage &&
      target.role === "admin" &&
      nextRole !== "admin" &&
      allUsers.filter((u) => u.role === "admin").length <= 1
    ) {
      toast.error("Cannot demote the last admin.");
      return;
    }
    try {
      await updateRoleMutation.mutateAsync({ id: target.id, role: nextRole });
      toast.success(
        `${target.name} is now ${roleLabel(nextRole).toLowerCase()}.`,
      );
    } catch (error) {
      toast.error(
        errorMessage(error, "We couldn't change this account's role."),
      );
    }
  };

  const confirmRoleChange = async () => {
    if (!pendingRoleChange) return;
    const { user, nextRole } = pendingRoleChange;
    await handleChangeRole(user, nextRole);
    setPendingRoleChange(null);
  };

  const csvInputRef = useRef<HTMLInputElement>(null);

  const syncCsvMutation = useMutation({
    mutationFn: (file: File) => syncSchoolIdsCsv(file),
    onSuccess: (result) => {
      invalidateDeletedOrDeactivatedDependents();
      toast.success(result.message);
    },
    onError: (error) => {
      toast.error(
        errorMessage(error, "We couldn't process the uploaded CSV file."),
      );
    },
  });

  const exportableUsers = useMemo(
    () => filteredUsers.filter((user) => user.role !== "admin"),
    [filteredUsers],
  );

  const exportUsersCsv = () => {
    if (exportableUsers.length === 0) return;
    const escapeCsvCell = (value: unknown) => {
      const raw = String(value ?? "").replace(/\r?\n/g, " ").trim();
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = [
      "school_id",
      "name",
      "email",
      "role",
      "status",
      "joined",
      "reports",
      "suspended_until",
      "suspension_reason",
    ];
    const rows = exportableUsers.map((user) =>
      [
        user.schoolId ?? "",
        user.name,
        user.email,
        roleLabel(user.role),
        getUserStatusLabel(user),
        user.joined,
        user.reportCount,
        user.suspendedUntil ?? "",
        user.suspensionReason ?? "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `foundit-users-${localTodayDate()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(
      `Exported ${exportableUsers.length} ${exportableUsers.length === 1 ? "user" : "users"} to CSV.`,
    );
  };

  const handleCsvFileChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPendingCsvFile(file);
  };

  const confirmCsvSync = async () => {
    if (!pendingCsvFile) return;
    const file = pendingCsvFile;
    try {
      await syncCsvMutation.mutateAsync(file);
    } finally {
      setPendingCsvFile(null);
    }
  };

  useEffect(() => {
    if (!pendingUser && !pendingCsvFile && !liftSuspendTarget) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (pendingCsvFile && !syncCsvMutation.isPending) {
        setPendingCsvFile(null);
      } else if (liftSuspendTarget && !suspendUserMutation.isPending) {
        setLiftSuspendTarget(null);
      } else if (pendingUser && !updateStatusMutation.isPending) {
        setPendingUser(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    liftSuspendTarget,
    pendingCsvFile,
    pendingUser,
    suspendUserMutation.isPending,
    syncCsvMutation.isPending,
    updateStatusMutation.isPending,
  ]);

  return (
    <>
      {usersQuery.isPending ? (
        <Panel
          ariaLabel="User Management"
          className="flex h-[calc(100dvh-7rem)] min-h-[30rem] flex-col overflow-hidden sm:h-[calc(100dvh-4rem)]"
        >
          <div
            className="flex min-h-0 flex-1 items-center justify-center px-5 py-10"
            role="status"
            aria-label="Loading accounts"
          >
            <div className="w-full max-w-2xl space-y-4" aria-hidden="true">
              <div className="h-4 w-40 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
              <div className="space-y-3">
                {Array.from({ length: 5 }, (_, index) => (
                  <div
                    key={index}
                    className="h-10 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-900"
                  />
                ))}
              </div>
            </div>
          </div>
        </Panel>
      ) : usersQuery.isError ? (
        <Panel
          ariaLabel="Unable to load accounts"
          className="flex h-[calc(100dvh-7rem)] min-h-[30rem] flex-col overflow-hidden sm:h-[calc(100dvh-4rem)]"
        >
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-5 py-10 text-center">
            <p className="text-sm text-red-700 dark:text-red-400" role="alert">
              {errorMessage(usersQuery.error, "We couldn't load accounts.")}
            </p>
            <button
              type="button"
              onClick={() => void usersQuery.refetch()}
              className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
            >
              Try again
            </button>
          </div>
        </Panel>
      ) : (
        <Panel
            ariaLabel="User Management"
            className="flex h-[calc(100dvh-7rem)] min-h-[30rem] flex-col overflow-hidden sm:h-[calc(100dvh-4rem)]"
            action={
              isAdmin ? (
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileChange}
                    className="hidden"
                    tabIndex={-1}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    disabled={exportableUsers.length === 0}
                    onClick={exportUsersCsv}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:cursor-not-allowed disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  >
                    <Download
                      className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    Export CSV
                  </button>
                  <button
                    type="button"
                    disabled={syncCsvMutation.isPending}
                    onClick={() => csvInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:cursor-wait disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  >
                    <Upload
                      className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    {syncCsvMutation.isPending
                      ? "Syncing CSV…"
                      : "Upload School IDs CSV"}
                  </button>
                </div>
              ) : undefined
            }
          >
            <div className="flex shrink-0 flex-col gap-3 border-b border-neutral-100 dark:border-neutral-800 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
              <PanelSearchInput
                value={query}
                onChange={updateQuery}
                placeholder="Search accounts by name or email…"
                className="w-full sm:w-72 lg:w-80"
              />
              <div className="flex flex-wrap gap-2">
                {isAdmin && (
                  <>
                    <label className="sr-only" htmlFor="user-group-select">
                      Filter by role
                    </label>
                    <select
                      id="user-group-select"
                      name="user-group"
                      value={activeRole}
                      onChange={(event) =>
                        handleRoleFilterChange(event.target.value as RoleFilter)
                      }
                      className="h-9 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
                    >
                      <option value="all">
                        All Users ({allUsers.length})
                      </option>
                      <option value="school_user">
                        School Users ({schoolUsers.length})
                      </option>
                      <option value="staff">
                        Staff ({staffUsers.length})
                      </option>
                    </select>
                  </>
                )}
                <label className="sr-only" htmlFor="user-status-filter">
                  Filter by status
                </label>
                <select
                  id="user-status-filter"
                  name="user-status"
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value as StatusFilter);
                    setCurrentPage(1);
                  }}
                  className="h-9 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2.5 text-xs text-neutral-700 dark:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
                >
                  <option>All statuses</option>
                  <option>Active</option>
                  <option>Suspended</option>
                  <option>Deactivated</option>
                </select>
                <button
                  type="button"
                  disabled={!hasActiveFilters}
                  onClick={handleClearFilters}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-white disabled:hover:text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 dark:disabled:hover:bg-neutral-900 dark:disabled:hover:text-neutral-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear filters
                </button>
              </div>
            </div>

            {pageUsers.length === 0 ? (
              <div className="flex min-h-0 flex-1 items-center justify-center px-5 py-10">
                <p className="text-center text-sm text-neutral-500 dark:text-neutral-400">
                  No accounts match these filters.
                </p>
              </div>
            ) : (
              <div
                ref={tableContainerRef}
                className="min-h-0 flex-1 overflow-auto"
              >
                <table className="w-full min-w-[920px] text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-neutral-50 dark:bg-neutral-800 text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    <tr>
                      <th scope="col" className="px-5 py-3">
                        User
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Email
                      </th>
                      <th scope="col" className="px-4 py-3">
                        School ID
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Role
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Joined
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Reports
                      </th>
                      <th scope="col" className="px-5 py-3">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageUsers.map((user) => {
                      const menuOpen = openMenu?.userId === user.id;
                      return (
                      <tr
                        key={user.id}
                        style={rowHeight ? { height: `${rowHeight}px` } : undefined}
                        className="border-b border-neutral-100 text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                      >
                        <td className="px-5 py-2">
                          <span className="block truncate font-semibold text-neutral-900 dark:text-neutral-100">
                            {user.name}
                          </span>
                        </td>
                        <td className="max-w-56 px-4 py-2">
                          <span className="block truncate">{user.email}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 tabular-nums text-neutral-500 dark:text-neutral-400">
                          {user.schoolId || "—"}
                        </td>
                        <td className="px-4 py-2">
                          <span className="whitespace-nowrap">
                            {roleLabel(user.role)}
                          </span>
                        </td>
                        <td className="px-4 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <StatusBadge status={getUserStatusLabel(user)} />
                            {user.isActive &&
                              isUserSuspended(user) &&
                              user.suspendedUntil && (
                                <span
                                  title={user.suspensionReason || undefined}
                                  className="text-[10px] text-amber-700 dark:text-amber-400"
                                >
                                  Until {formatShortDate(user.suspendedUntil)}
                                </span>
                              )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2">
                          {user.joined}
                        </td>
                        <td className="px-4 py-2 tabular-nums">
                          {user.reportCount}
                        </td>
                        <td className="px-5 py-2">
                          {user.id !== currentUser?.id && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                aria-label={`Actions for ${user.name}`}
                                aria-haspopup="menu"
                                aria-expanded={menuOpen}
                                onClick={(event) =>
                                  handleToggleUserMenu(
                                    user.id,
                                    event.currentTarget,
                                  )
                                }
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                              >
                                <MoreVertical
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                      );
                    })}
                    {Array.from(
                      { length: Math.max(0, PAGE_SIZE - pageUsers.length) },
                      (_, index) => (
                        <tr
                          key={`empty-row-${index}`}
                          aria-hidden="true"
                          style={
                            rowHeight ? { height: `${rowHeight}px` } : undefined
                          }
                        >
                          <td colSpan={8} />
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {filteredUsers.length > 0 && (
              <div className="shrink-0 border-t border-neutral-100 px-5 py-3 dark:border-neutral-800">
                <ReviewPager
                  page={page}
                  totalPages={pageCount}
                  rangeStart={rangeStart}
                  rangeEnd={rangeEnd}
                  totalItems={filteredUsers.length}
                  itemUnitLabel={
                    activeRole === "all" || activeRole === "school_user"
                      ? filteredUsers.length === 1
                        ? "user"
                        : "users"
                      : activeRole === "staff"
                        ? "staff"
                        : filteredUsers.length === 1
                          ? "admin"
                          : "admins"
                  }
                  showRange
                  onPageChange={setCurrentPage}
                />
              </div>
            )}
          </Panel>
      )}

      {openMenu &&
        openMenuUser &&
        createPortal(
          <div
            ref={openMenuRef}
            role="menu"
            aria-label={`Actions for ${openMenuUser.name}`}
            style={{
              top: openMenu.top,
              left: openMenu.left,
              transform: openMenu.openUpward ? "translateY(-100%)" : undefined,
            }}
            className="fixed z-50 w-48 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
          >
            {openMenuUser.id !== currentUser?.id &&
              openMenuUser.isActive &&
              !isUserSuspended(openMenuUser) &&
              openMenuUser.role === "school_user" && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={updateRoleMutation.isPending}
                  onClick={() => {
                    setOpenMenu(null);
                    setPendingRoleChange({
                      user: openMenuUser,
                      nextRole: "staff",
                      actionLabel: "Promote to Staff",
                    });
                  }}
                  className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                >
                  Promote to Staff
                </button>
              )}
            {openMenuUser.id !== currentUser?.id &&
              openMenuUser.role === "staff" && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={updateRoleMutation.isPending}
                  onClick={() => {
                    setOpenMenu(null);
                    setPendingRoleChange({
                      user: openMenuUser,
                      nextRole: "school_user",
                      actionLabel: "Demote to School User",
                    });
                  }}
                  className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                >
                  Demote to School User
                </button>
              )}
            {openMenuUser.id !== currentUser?.id &&
              openMenuUser.role === "admin" && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={updateRoleMutation.isPending}
                  onClick={() => {
                    setOpenMenu(null);
                    setPendingRoleChange({
                      user: openMenuUser,
                      nextRole: "staff",
                      actionLabel: "Demote to Staff",
                    });
                  }}
                  className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                >
                  Demote to Staff
                </button>
              )}
            {openMenuUser.id !== currentUser?.id &&
              openMenuUser.role !== "admin" &&
              openMenuUser.isActive &&
              (isUserSuspended(openMenuUser) ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={suspendUserMutation.isPending}
                  onClick={() => {
                    setOpenMenu(null);
                    setLiftSuspendTarget(openMenuUser);
                  }}
                  className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-amber-700 transition-colors hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:opacity-50 dark:text-amber-400 dark:hover:bg-amber-500/10"
                >
                  Lift suspension
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  disabled={suspendUserMutation.isPending}
                  onClick={() => {
                    setOpenMenu(null);
                    setSuspendTarget(openMenuUser);
                  }}
                  className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-amber-700 transition-colors hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:opacity-50 dark:text-amber-400 dark:hover:bg-amber-500/10"
                >
                  Suspend account
                </button>
              ))}
            <button
              type="button"
              role="menuitem"
              disabled={updateStatusMutation.isPending}
              onClick={() => {
                setOpenMenu(null);
                setPendingUser(openMenuUser);
              }}
              className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              {openMenuUser.isActive ? "Deactivate" : "Activate"}
            </button>
          </div>,
          document.body,
        )}

      {pendingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-neutral-950/50 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !updateStatusMutation.isPending
            ) {
              setPendingUser(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="user-status-title"
            aria-describedby="user-status-description"
            className="w-full max-w-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-xl"
          >
            <h2
              id="user-status-title"
              className="text-base font-bold text-neutral-900 dark:text-neutral-100"
            >
              {pendingUser.isActive
                ? "Deactivate account?"
                : "Activate account?"}
            </h2>
            <p
              id="user-status-description"
              className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
            >
              {pendingUser.isActive ? (
                <>
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                    {pendingUser.name}
                  </span>{" "}
                  will lose access to FoundIt immediately and be signed out of
                  all sessions.
                </>
              ) : (
                <>
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                    {pendingUser.name}
                  </span>{" "}
                  will regain access to FoundIt.
                </>
              )}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingUser(null)}
                disabled={updateStatusMutation.isPending}
                className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmStatusChange()}
                disabled={updateStatusMutation.isPending}
                className="h-9 rounded-lg bg-[#E5192D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:opacity-50"
              >
                {updateStatusMutation.isPending
                  ? "Saving…"
                  : pendingUser.isActive
                    ? "Deactivate"
                    : "Activate"}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingRoleChange && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-neutral-950/50 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !updateRoleMutation.isPending
            ) {
              setPendingRoleChange(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="user-role-change-title"
            aria-describedby="user-role-change-description"
            className="w-full max-w-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-xl"
          >
            <h2
              id="user-role-change-title"
              className="text-base font-bold text-neutral-900 dark:text-neutral-100"
            >
              {pendingRoleChange.actionLabel}?
            </h2>
            <p
              id="user-role-change-description"
              className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
            >
              Change{" "}
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                {pendingRoleChange.user.name}
              </span>
              &rsquo;s role to{" "}
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                {roleLabel(pendingRoleChange.nextRole)}
              </span>
              ?
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingRoleChange(null)}
                disabled={updateRoleMutation.isPending}
                className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmRoleChange()}
                disabled={updateRoleMutation.isPending}
                className="h-9 rounded-lg bg-[#E5192D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:opacity-50"
              >
                {updateRoleMutation.isPending
                  ? "Saving…"
                  : pendingRoleChange.actionLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingCsvFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-neutral-950/50 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !syncCsvMutation.isPending
            ) {
              setPendingCsvFile(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="csv-sync-title"
            aria-describedby="csv-sync-description"
            className="w-full max-w-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-xl"
          >
            <h2
              id="csv-sync-title"
              className="text-base font-bold text-neutral-900 dark:text-neutral-100"
            >
              Sync School IDs from CSV?
            </h2>
            <p
              id="csv-sync-description"
              className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
            >
              School users not in{" "}
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                {pendingCsvFile.name}
              </span>{" "}
              will be deactivated. Staff and admins are unaffected.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingCsvFile(null)}
                disabled={syncCsvMutation.isPending}
                className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmCsvSync()}
                disabled={syncCsvMutation.isPending}
                className="h-9 rounded-lg bg-[#E5192D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-50"
              >
                {syncCsvMutation.isPending ? "Syncing…" : "Sync School IDs"}
              </button>
            </div>
          </div>
        </div>
      )}
      {liftSuspendTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-neutral-950/50 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !suspendUserMutation.isPending
            ) {
              setLiftSuspendTarget(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="user-lift-suspension-title"
            aria-describedby="user-lift-suspension-description"
            className="w-full max-w-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-xl"
          >
            <h2
              id="user-lift-suspension-title"
              className="text-base font-bold text-neutral-900 dark:text-neutral-100"
            >
              Lift suspension?
            </h2>
            <p
              id="user-lift-suspension-description"
              className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
            >
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                {liftSuspendTarget.name}
              </span>{" "}
              will regain access to FoundIt immediately.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLiftSuspendTarget(null)}
                disabled={suspendUserMutation.isPending}
                className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmLiftSuspension()}
                disabled={suspendUserMutation.isPending}
                className="h-9 rounded-lg bg-[#E5192D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-50"
              >
                {suspendUserMutation.isPending ? "Lifting…" : "Lift suspension"}
              </button>
            </div>
          </div>
        </div>
      )}

      <SuspendUserModal
        key={suspendTarget?.id ?? "closed"}
        user={suspendTarget}
        isSubmitting={suspendUserMutation.isPending}
        onCancel={() => setSuspendTarget(null)}
        onConfirm={handleConfirmSuspend}
      />
    </>
  );
}
