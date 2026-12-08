import { useMemo } from "react";
import { ArrowUpRight } from "lucide-react";
import type { ClaimRequest } from "@/types/claim";
import { AnalyticsSection } from "./AnalyticsSection";
import {
  computeDashboardSummary,
  computeTopBuildings,
  computeTopCategories,
} from "./dashboardAnalytics";
import type { AdminReport, AdminSection } from "./types";

export function Overview({
  reports,
  claims,
  returnRequests,
  onNavigate,
}: {
  reports: AdminReport[];
  claims: ClaimRequest[];
  returnRequests: ClaimRequest[];
  onNavigate: (section: AdminSection | "returns") => void;
}) {
  const summary = useMemo(
    () => computeDashboardSummary(reports, claims, returnRequests),
    [reports, claims, returnRequests],
  );
  const topCategories = useMemo(
    () => computeTopCategories(reports, 6),
    [reports],
  );
  const topBuildings = useMemo(
    () => computeTopBuildings(reports, 6),
    [reports],
  );

  const osaSharePct =
    summary.unclaimedFoundCount > 0
      ? Math.round(
          (summary.unclaimedInOsaCount / summary.unclaimedFoundCount) * 100,
        )
      : 0;

  const statCards: Array<{
    label: string;
    value: number;
    meta: string;
    target: AdminSection | "returns";
  }> = [
    {
      label: "Claims to review",
      value: summary.pendingClaimsCount,
      meta:
        summary.pendingClaimsCount === 1
          ? "Pending ownership request"
          : "Pending ownership requests",
      target: "claims",
    },
    {
      label: "Return requests",
      value: summary.pendingReturnsCount,
      meta:
        summary.pendingReturnsCount === 1
          ? "Pending finder handover"
          : "Pending finder handovers",
      target: "returns",
    },
    {
      label: "Unclaimed at OSA",
      value: summary.unclaimedInOsaCount,
      meta: `${summary.unclaimedWithFinderCount} still with finder`,
      target: "items",
    },
    {
      label: "Awaiting pickup",
      value: summary.awaitingPickupCount,
      meta: `${summary.approvedClaimsCount} ${summary.approvedClaimsCount === 1 ? "claim" : "claims"} · ${summary.approvedReturnsCount} ${summary.approvedReturnsCount === 1 ? "return" : "returns"}`,
      target: "claims",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Row 1: Four equal-height operational KPI cards */}
      <section
        aria-label="Operational overview"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {statCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.target)}
            className="group flex cursor-pointer flex-col justify-between rounded-2xl bg-white p-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors duration-150 hover:bg-neutral-50/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:bg-neutral-900 dark:shadow-none dark:hover:bg-neutral-800/80 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                {card.label}
              </span>
              <ArrowUpRight
                className="h-4 w-4 shrink-0 text-neutral-400 transition-[color,transform] duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-neutral-900 dark:text-neutral-500 dark:group-hover:text-neutral-100"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </div>

            <div className="mt-5">
              <p className="text-[32px] font-medium leading-none tracking-[-0.02em] text-neutral-900 tabular-nums dark:text-neutral-100">
                {card.value}
              </p>
              <p className="mt-2 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                {card.meta}
              </p>
            </div>
          </button>
        ))}
      </section>

      {/* Row 2: Balanced 2-card summary — Report totals (7 cols) + Physical custody at OSA (5 cols) */}
      <section
        aria-label="OSA custody and report totals"
        className="grid grid-cols-1 gap-4 lg:grid-cols-12"
      >
        <div className="grid grid-cols-2 divide-y divide-neutral-100 rounded-2xl bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:divide-neutral-800 dark:bg-neutral-900 dark:shadow-none sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:col-span-7">
          <button
            type="button"
            onClick={() => onNavigate("items")}
            className="group flex cursor-pointer flex-col justify-between rounded-xl px-4 py-3 text-left transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:hover:bg-neutral-800/60"
          >
            <span className="text-xs text-neutral-500 transition-colors group-hover:text-neutral-900 dark:text-neutral-400 dark:group-hover:text-neutral-100">
              Lost reports
            </span>
            <span className="mt-1.5 text-xl font-semibold leading-none text-neutral-900 tabular-nums dark:text-neutral-100">
              {summary.lostCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("items")}
            className="group flex cursor-pointer flex-col justify-between rounded-xl px-4 py-3 text-left transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:hover:bg-neutral-800/60"
          >
            <span className="text-xs text-neutral-500 transition-colors group-hover:text-neutral-900 dark:text-neutral-400 dark:group-hover:text-neutral-100">
              Found reports
            </span>
            <span className="mt-1.5 text-xl font-semibold leading-none text-neutral-900 tabular-nums dark:text-neutral-100">
              {summary.foundCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("reported")}
            className="group flex cursor-pointer flex-col justify-between rounded-xl px-4 py-3 text-left transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:hover:bg-neutral-800/60"
          >
            <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500 transition-colors group-hover:text-neutral-900 dark:text-neutral-400 dark:group-hover:text-neutral-100">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  summary.flaggedPostsCount > 0
                    ? "bg-[#E5192D]"
                    : "bg-neutral-300 dark:bg-neutral-700"
                }`}
                aria-hidden="true"
              />
              Flagged posts
            </span>
            <span
              className={`mt-1.5 text-xl font-semibold leading-none tabular-nums ${
                summary.flaggedPostsCount > 0
                  ? "text-[#E5192D] dark:text-red-400"
                  : "text-neutral-900 dark:text-neutral-100"
              }`}
            >
              {summary.flaggedPostsCount}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("items")}
          className="group flex cursor-pointer flex-col justify-center rounded-2xl bg-white px-5 py-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:bg-neutral-50/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:bg-neutral-900 dark:shadow-none dark:hover:bg-neutral-800/80 lg:col-span-5"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
              Physical custody at OSA
            </span>
            <span className="text-sm font-semibold text-neutral-900 tabular-nums dark:text-neutral-100">
              {osaSharePct}%
            </span>
          </div>
          <div
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"
            role="progressbar"
            aria-valuenow={osaSharePct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Percentage of unclaimed found items in OSA custody"
          >
            <div
              className="h-full origin-left rounded-full bg-[#E5192D] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: `scaleX(${osaSharePct / 100})` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
            <span>{summary.unclaimedInOsaCount} at OSA</span>
            <span>{summary.unclaimedWithFinderCount} still with finder</span>
          </div>
        </button>
      </section>

      <AnalyticsSection
        reports={reports}
        topCategories={topCategories}
        topBuildings={topBuildings}
      />
    </div>
  );
}
