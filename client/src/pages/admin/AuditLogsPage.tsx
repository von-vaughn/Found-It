import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowUpRight, Download, RotateCcw, X } from "lucide-react";
import { DatePickerField } from "@/components/DatePickerField";
import { Panel, PanelSearchInput } from "@/components/admin/Panel";
import { ReviewPager } from "@/components/admin/ReviewLayout";
import { localTodayDate } from "@/lib/date";
import { AdminLayout } from "./AdminLayout";
import { roleLabel } from "./AdminAccountsManager";
import {
  actionLabel,
  entityTypeLabel,
  filterAuditLogs,
  getAuditEntityTarget,
  useAuditLogs,
  type AuditLogEntry,
} from "@/lib/auditLog";

const PAGE_SIZE = 10;

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatFullTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en", {
    dateStyle: "long",
    timeStyle: "medium",
  }).format(date);
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function AuditLogsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [actionFilter, setActionFilter] = useState(
    () => searchParams.get("action") ?? "All actions",
  );
  const [entityFilter, setEntityFilter] = useState(
    () => searchParams.get("entity") ?? "All types",
  );
  const [roleFilter, setRoleFilter] = useState(() => {
    const raw = searchParams.get("role");
    return raw === "admin" || raw === "staff" ? raw : "All roles";
  });
  const [dateFrom, setDateFrom] = useState(
    () => searchParams.get("from") ?? "",
  );
  const [dateTo, setDateTo] = useState(() => searchParams.get("to") ?? "");
  const [currentPage, setCurrentPage] = useState(() => {
    const parsed = Number.parseInt(searchParams.get("page") ?? "1", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  });
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const detailDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = detailDialogRef.current;
    if (selectedLog && dialog && !dialog.open) {
      dialog.showModal();
    }
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, [selectedLog]);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (query) next.set("q", query);
    else next.delete("q");
    if (actionFilter !== "All actions") next.set("action", actionFilter);
    else next.delete("action");
    if (entityFilter !== "All types") next.set("entity", entityFilter);
    else next.delete("entity");
    if (roleFilter !== "All roles") next.set("role", roleFilter);
    else next.delete("role");
    if (dateFrom) next.set("from", dateFrom);
    else next.delete("from");
    if (dateTo) next.set("to", dateTo);
    else next.delete("to");
    if (currentPage > 1) next.set("page", String(currentPage));
    else next.delete("page");
    if (next.toString() === searchParams.toString()) return;
    setSearchParams(next, { replace: true });
  }, [
    actionFilter,
    currentPage,
    dateFrom,
    dateTo,
    entityFilter,
    query,
    roleFilter,
    searchParams,
    setSearchParams,
  ]);

  const { data: logs = [], isLoading, isError, refetch } = useAuditLogs();

  const filtered = useMemo(
    () =>
      filterAuditLogs(logs, {
        query,
        action: actionFilter,
        entityType: entityFilter,
        role: roleFilter,
        dateFrom,
        dateTo,
      }),
    [logs, query, actionFilter, entityFilter, roleFilter, dateFrom, dateTo],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(currentPage, pageCount);
  const pageLogs = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rangeStart = filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, filtered.length);

  const updateDateFrom = (value: string) => {
    setDateFrom(value);
    if (value && dateTo && value > dateTo) {
      setDateTo(value);
    }
    setCurrentPage(1);
  };

  const updateDateTo = (value: string) => {
    setDateTo(value);
    if (value && dateFrom && value < dateFrom) {
      setDateFrom(value);
    }
    setCurrentPage(1);
  };

  const hasActiveFilters =
    Boolean(query.trim()) ||
    actionFilter !== "All actions" ||
    entityFilter !== "All types" ||
    roleFilter !== "All roles" ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const handleClearFilters = () => {
    setQuery("");
    setActionFilter("All actions");
    setEntityFilter("All types");
    setRoleFilter("All roles");
    setDateFrom("");
    setDateTo("");
    setCurrentPage(1);
  };

  const exportCsv = () => {
    if (filtered.length === 0) return;
    const header = [
      "timestamp",
      "actor_name",
      "actor_role",
      "action",
      "entity_type",
      "entity_id",
      "summary",
    ];
    const rows = filtered.map((log) =>
      [
        log.createdAt,
        log.actorName,
        roleLabel(log.actorRole),
        log.action,
        log.entityType,
        log.entityId,
        log.summary.replace(/\s+/g, " ").trim(),
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `foundit-audit-logs-${localTodayDate()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const selectedEntityTarget = selectedLog
    ? getAuditEntityTarget(selectedLog)
    : null;

  return (
    <AdminLayout activeSection="audit">
      <Panel
        ariaLabel="Audit trail"
        className="flex h-[calc(100dvh-7rem)] min-h-[30rem] flex-col overflow-hidden sm:h-[calc(100dvh-4rem)]"
        action={
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={exportCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        }
      >
        <div className="flex shrink-0 flex-col gap-3 border-b border-neutral-100 dark:border-neutral-800 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
          <PanelSearchInput
            value={query}
            onChange={(value) => {
              setQuery(value);
              setCurrentPage(1);
            }}
            placeholder="Search by staff, admin, ID, or summary…"
            className="w-full sm:w-64 lg:w-72"
          />
          <div className="flex flex-wrap gap-2">
            <label className="sr-only" htmlFor="audit-role-filter">
              Filter by role
            </label>
            <select
              id="audit-role-filter"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(event.target.value);
                setCurrentPage(1);
              }}
              className="h-9 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2.5 text-xs text-neutral-700 dark:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
            >
              <option value="All roles">All roles</option>
              <option value="admin">Admin</option>
              <option value="staff">Staff</option>
            </select>

            <label className="sr-only" htmlFor="audit-action-filter">
              Filter by action
            </label>
            <select
              id="audit-action-filter"
              value={actionFilter}
              onChange={(event) => {
                setActionFilter(event.target.value);
                setCurrentPage(1);
              }}
              className="h-9 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2.5 text-xs text-neutral-700 dark:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
            >
              <option>All actions</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="claimed">Claimed</option>
              <option value="returned">Returned</option>
              <option value="published">Published</option>
              <option value="created">Created</option>
              <option value="updated">Updated</option>
              <option value="deleted">Deleted</option>
              <option value="viewed">Viewed</option>
            </select>

            <label className="sr-only" htmlFor="audit-entity-filter">
              Filter by entity type
            </label>
            <select
              id="audit-entity-filter"
              value={entityFilter}
              onChange={(event) => {
                setEntityFilter(event.target.value);
                setCurrentPage(1);
              }}
              className="h-9 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2.5 text-xs text-neutral-700 dark:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
            >
              <option>All types</option>
              <option>Claim</option>
              <option>Return</option>
              <option>Item</option>
              <option>User</option>
              <option>Category</option>
              <option>Building</option>
            </select>

            <div className="flex items-center gap-1.5">
              <label className="sr-only" htmlFor="audit-date-from">
                From date
              </label>
              <div className="w-36">
                <DatePickerField
                  id="audit-date-from"
                  value={dateFrom}
                  onChange={updateDateFrom}
                  max={dateTo || localTodayDate()}
                  allowClear
                  placeholder="From date"
                  className="h-9 w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2.5 text-xs text-neutral-700 dark:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
                />
              </div>
              <span
                className="text-xs text-neutral-400 dark:text-neutral-500"
                aria-hidden="true"
              >
                –
              </span>
              <label className="sr-only" htmlFor="audit-date-to">
                To date
              </label>
              <div className="w-36">
                <DatePickerField
                  id="audit-date-to"
                  value={dateTo}
                  onChange={updateDateTo}
                  min={dateFrom || undefined}
                  max={localTodayDate()}
                  allowClear
                  placeholder="To date"
                  className="h-9 w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2.5 text-xs text-neutral-700 dark:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
                />
              </div>
            </div>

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

        {isLoading ? (
          <div className="flex min-h-0 flex-1 items-center justify-center px-5 py-10">
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Loading audit logs…
            </p>
          </div>
        ) : isError ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-5 py-10">
            <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
              Could not load audit logs.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900"
            >
              Retry
            </button>
          </div>
        ) : pageLogs.length === 0 ? (
          <div className="flex min-h-0 flex-1 items-center justify-center px-5 py-10">
            <p className="text-center text-sm text-neutral-500 dark:text-neutral-400">
              No audit events match these filters.
            </p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[880px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-neutral-50 dark:bg-neutral-800 text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                <tr>
                  <th scope="col" className="px-5 py-3">
                    Staff / Admin
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Action
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Entity
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Summary
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {pageLogs.map((log) => (
                  <tr
                    key={log.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`View audit event details: ${actionLabel(log.action)} ${entityTypeLabel(log.entityType)} by ${log.actorName}`}
                    onClick={() => setSelectedLog(log)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedLog(log);
                      }
                    }}
                    className="cursor-pointer text-neutral-700 transition-colors hover:bg-neutral-50/90 focus-visible:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E5192D] dark:text-neutral-300 dark:hover:bg-neutral-800/60 dark:focus-visible:bg-neutral-800/60"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-[11px] font-bold text-white"
                        >
                          {initials(log.actorName)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-neutral-900 dark:text-neutral-100">
                            {log.actorName}
                          </span>
                          <span className="block truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                            {roleLabel(log.actorRole)}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="whitespace-nowrap font-medium text-neutral-900 dark:text-neutral-100">
                        {actionLabel(log.action)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="whitespace-nowrap text-neutral-600 dark:text-neutral-400">
                        {entityTypeLabel(log.entityType)}
                      </span>
                    </td>
                    <td className="max-w-md px-4 py-3.5">
                      <span className="line-clamp-2 leading-relaxed">
                        {log.summary || "—"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {formatTimestamp(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="shrink-0 border-t border-neutral-100 px-5 py-3 dark:border-neutral-800">
          <ReviewPager
            page={page}
            totalPages={pageCount}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            totalItems={filtered.length}
            itemUnitLabel={filtered.length === 1 ? "event" : "events"}
            showRange
            onPageChange={setCurrentPage}
          />
        </div>
      </Panel>

      {selectedLog && (
        <dialog
          ref={detailDialogRef}
          aria-labelledby="audit-detail-title"
          onCancel={(event) => {
            event.preventDefault();
            setSelectedLog(null);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedLog(null);
            }
          }}
          className="fixed inset-0 m-auto max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-neutral-200 bg-white p-0 text-neutral-900 shadow-2xl backdrop:bg-neutral-950/50 backdrop:backdrop-blur-[1px] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4 dark:border-neutral-800">
            <h2
              id="audit-detail-title"
              className="text-sm font-bold text-neutral-900 dark:text-neutral-100"
            >
              Audit event details
            </h2>
            <button
              type="button"
              onClick={() => setSelectedLog(null)}
              aria-label="Close audit event details"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="max-h-[calc(90dvh-8.5rem)] space-y-5 overflow-y-auto px-5 py-4 text-xs">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-white"
              >
                {initials(selectedLog.actorName)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {selectedLog.actorName}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {roleLabel(selectedLog.actorRole)}
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-neutral-100 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-800/40">
              <div>
                <dt className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Action
                </dt>
                <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                  {actionLabel(selectedLog.action)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Entity
                </dt>
                <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                  {entityTypeLabel(selectedLog.entityType)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Date &amp; time
                </dt>
                <dd className="mt-0.5 text-neutral-800 dark:text-neutral-200">
                  {formatFullTimestamp(selectedLog.createdAt)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Record ID
                </dt>
                <dd className="mt-0.5 break-all font-mono text-[11px] text-neutral-700 dark:text-neutral-300">
                  {selectedLog.entityId}
                </dd>
              </div>
            </dl>

            <div>
              <p className="mb-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                Summary
              </p>
              <p className="whitespace-pre-wrap break-words rounded-xl border border-neutral-100 bg-white p-3.5 leading-relaxed text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950/40 dark:text-neutral-200">
                {selectedLog.summary || "—"}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-neutral-100 px-5 py-3.5 dark:border-neutral-800">
            {selectedEntityTarget && (
              <button
                type="button"
                onClick={() => {
                  const destination = selectedEntityTarget.to;
                  setSelectedLog(null);
                  navigate(destination);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#E5192D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
              >
                {selectedEntityTarget.label}
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedLog(null)}
              className="inline-flex h-9 items-center rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              Close
            </button>
          </div>
        </dialog>
      )}
    </AdminLayout>
  );
}
