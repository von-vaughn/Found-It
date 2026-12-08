import { useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { paths } from "@/routes/paths";
import {
  computeMonthlyReportsTrend,
  getAvailableReportYears,
  type RankedCount,
} from "./dashboardAnalytics";
import type { AdminReport } from "./types";

const CATEGORY_SWATCHES = [
  { stroke: "stroke-[#E5192D]", dot: "bg-[#E5192D]" },
  { stroke: "stroke-neutral-900 dark:stroke-neutral-200", dot: "bg-neutral-900 dark:bg-neutral-200" },
  { stroke: "stroke-emerald-500", dot: "bg-emerald-500" },
  { stroke: "stroke-amber-500", dot: "bg-amber-500" },
  { stroke: "stroke-sky-500", dot: "bg-sky-500" },
  { stroke: "stroke-violet-500", dot: "bg-violet-500" },
] as const;

const DONUT_RADIUS = 64;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

interface ChartPoint {
  x: number;
  y: number;
}

const CHART_WIDTH = 1000;
const CHART_HEIGHT = 240;

/**
 * Builds a monotone cubic SVG path (Fritsch-Carlson) so smooth curves never
 * overshoot below zero or above local count peaks.
 */
function buildSmoothPath(points: ChartPoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  const n = points.length;
  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];

  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1].x - points[i].x);
    dy.push(points[i + 1].y - points[i].y);
    slopes.push(dy[i] / (dx[i] || 1));
  }

  const tangents: number[] = [slopes[0]];
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents.push(0);
    } else {
      tangents.push((slopes[i - 1] + slopes[i]) / 2);
    }
  }
  tangents.push(slopes[n - 2]);

  for (let i = 0; i < n - 1; i++) {
    if (slopes[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const mag = Math.hypot(a, b);
      if (mag > 3) {
        const scale = 3 / mag;
        tangents[i] = scale * a * slopes[i];
        tangents[i + 1] = scale * b * slopes[i];
      }
    }
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const step = dx[i] / 3;
    const cp1x = points[i].x + step;
    const cp1y = points[i].y + tangents[i] * step;
    const cp2x = points[i + 1].x - step;
    const cp2y = points[i + 1].y - tangents[i + 1] * step;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${points[i + 1].x.toFixed(1)} ${points[i + 1].y.toFixed(1)}`;
  }
  return d;
}

function buildAreaPath(points: ChartPoint[], baselineY: number): string {
  if (points.length === 0) return "";
  const line = buildSmoothPath(points);
  const first = points[0];
  const last = points[points.length - 1];
  return `${line} L ${last.x.toFixed(1)} ${baselineY} L ${first.x.toFixed(1)} ${baselineY} Z`;
}

const MONTH_OPTIONS = [
  { value: "all", label: "All months" },
  { value: "0", label: "January" },
  { value: "1", label: "February" },
  { value: "2", label: "March" },
  { value: "3", label: "April" },
  { value: "4", label: "May" },
  { value: "5", label: "June" },
  { value: "6", label: "July" },
  { value: "7", label: "August" },
  { value: "8", label: "September" },
  { value: "9", label: "October" },
  { value: "10", label: "November" },
  { value: "11", label: "December" },
] as const;

export function AnalyticsSection({
  reports,
  topCategories,
  topBuildings,
}: {
  reports: AdminReport[];
  topCategories: RankedCount[];
  topBuildings: RankedCount[];
}) {
  const navigate = useNavigate();
  const gradientId = useId();
  const [selectedYear, setSelectedYear] = useState<number>(() =>
    new Date().getFullYear(),
  );
  const [selectedMonth, setSelectedMonth] = useState<number | "all">(() =>
    new Date().getMonth(),
  );
  const [hoveredBucketKey, setHoveredBucketKey] = useState<string | null>(null);
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  const availableYears = useMemo(
    () => getAvailableReportYears(reports),
    [reports],
  );
  const effectiveYear = availableYears.includes(selectedYear)
    ? selectedYear
    : availableYears[0];

  const trendBuckets = useMemo(
    () => computeMonthlyReportsTrend(reports, effectiveYear, selectedMonth),
    [reports, effectiveYear, selectedMonth],
  );

  const activePeriodLabel =
    selectedMonth === "all"
      ? `Year ${effectiveYear}`
      : `${MONTH_OPTIONS[selectedMonth + 1]?.label ?? ""} ${effectiveYear}`;

  const periodTotals = useMemo(
    () =>
      trendBuckets.reduce(
        (acc, bucket) => ({
          lost: acc.lost + bucket.lost,
          found: acc.found + bucket.found,
        }),
        { lost: 0, found: 0 },
      ),
    [trendBuckets],
  );

  const rawMax = Math.max(
    ...trendBuckets.map((bucket) => Math.max(bucket.lost, bucket.found)),
    0,
  );
  // Round Y-axis ceiling to an even step so ticks stay clean integers.
  const yAxisMax = rawMax <= 2 ? 2 : Math.ceil(rawMax / 2) * 2;
  const yTicks = [yAxisMax, Math.round(yAxisMax / 2), 0];

  const hoveredBucketIndex = hoveredBucketKey
    ? trendBuckets.findIndex((bucket) => bucket.key === hoveredBucketKey)
    : -1;
  const hoveredBucket =
    hoveredBucketIndex >= 0 ? trendBuckets[hoveredBucketIndex] : null;

  const { foundPoints, lostPoints, foundLinePath, foundAreaPath, lostLinePath } =
    useMemo(() => {
      const count = trendBuckets.length;
      if (count === 0) {
        return {
          foundPoints: [] as ChartPoint[],
          lostPoints: [] as ChartPoint[],
          foundLinePath: "",
          foundAreaPath: "",
          lostLinePath: "",
        };
      }
      const toY = (value: number) =>
        CHART_HEIGHT - (value / yAxisMax) * CHART_HEIGHT;
      const toX = (index: number) => ((index + 0.5) / count) * CHART_WIDTH;

      const fPts = trendBuckets.map((bucket, index) => ({
        x: toX(index),
        y: toY(bucket.found),
      }));
      const lPts = trendBuckets.map((bucket, index) => ({
        x: toX(index),
        y: toY(bucket.lost),
      }));

      return {
        foundPoints: fPts,
        lostPoints: lPts,
        foundLinePath: buildSmoothPath(fPts),
        foundAreaPath: buildAreaPath(fPts, CHART_HEIGHT),
        lostLinePath: buildSmoothPath(lPts),
      };
    }, [trendBuckets, yAxisMax]);

  const maxBuildingCount = Math.max(
    ...topBuildings.map((row) => row.count),
    1,
  );

  const categoryTotal = useMemo(
    () => topCategories.reduce((sum, row) => sum + row.count, 0),
    [topCategories],
  );

  const donutSegments = useMemo(() => {
    if (categoryTotal === 0) return [];
    const gap = topCategories.length > 1 ? 3 : 0;
    let accumulated = 0;
    return topCategories.map((row, index) => {
      const rawLength = (row.count / categoryTotal) * DONUT_CIRCUMFERENCE;
      const segmentLength = Math.max(2, rawLength - gap);
      const offset = -accumulated;
      accumulated += rawLength;
      const swatch = CATEGORY_SWATCHES[index % CATEGORY_SWATCHES.length];
      return {
        row,
        swatch,
        segmentLength,
        offset,
      };
    });
  }, [categoryTotal, topCategories]);

  const activeCategory = hoveredCategory
    ? topCategories.find((row) => row.label === hoveredCategory) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* Row 3: Primary chart */}
      <section
        aria-labelledby="reports-trend-heading"
        className="flex flex-col rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:bg-neutral-900 dark:shadow-none sm:p-6"
      >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2
                  id="reports-trend-heading"
                  className="text-sm font-medium text-neutral-900 dark:text-neutral-100"
                >
                  Reports over time
                </h2>
                <p className="mt-1 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                  {hoveredBucket ? (
                    <span className="font-medium text-neutral-900 dark:text-neutral-100">
                      {hoveredBucket.label} · {hoveredBucket.found} found ·{" "}
                      {hoveredBucket.lost} lost
                    </span>
                  ) : (
                    <span>
                      {activePeriodLabel} · {periodTotals.found} found ·{" "}
                      {periodTotals.lost} lost
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="trend-month-filter">
                  Filter trend by month
                </label>
                <select
                  id="trend-month-filter"
                  value={
                    selectedMonth === "all" ? "all" : String(selectedMonth)
                  }
                  onChange={(event) => {
                    const val = event.target.value;
                    setSelectedMonth(val === "all" ? "all" : Number(val));
                    setHoveredBucketKey(null);
                  }}
                  className="h-9 rounded-lg border border-neutral-200 bg-neutral-50 px-3 text-xs font-medium text-neutral-700 transition-colors duration-150 hover:border-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-800 dark:bg-neutral-800 dark:text-neutral-200"
                >
                  {MONTH_OPTIONS.map((month) => (
                    <option key={month.value} value={month.value}>
                      {month.label}
                    </option>
                  ))}
                </select>

                <label className="sr-only" htmlFor="trend-year-filter">
                  Filter trend by year
                </label>
                <select
                  id="trend-year-filter"
                  value={String(effectiveYear)}
                  onChange={(event) => {
                    setSelectedYear(Number(event.target.value));
                    setHoveredBucketKey(null);
                  }}
                  className="h-9 rounded-lg border border-neutral-200 bg-neutral-50 px-3 text-xs font-medium tabular-nums text-neutral-700 transition-colors duration-150 hover:border-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-800 dark:bg-neutral-800 dark:text-neutral-200"
                >
                  {availableYears.map((year) => (
                    <option key={year} value={String(year)}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Series legend */}
            <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-neutral-600 dark:text-neutral-400">
              <span className="inline-flex items-center gap-2">
                <span className="inline-flex items-center">
                  <span className="h-0.5 w-4 rounded-full bg-[#E5192D]" />
                </span>
                Found
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="inline-flex items-center">
                  <span className="w-4 border-t-2 border-dashed border-neutral-400 dark:border-neutral-500" />
                </span>
                Lost
              </span>
            </div>

            {/* Primary chart body (288px plot height) */}
            <div className="mt-6 flex flex-1 gap-3">
              <div
                className="flex h-72 flex-col justify-between pb-7 text-right font-mono text-xs text-neutral-400 tabular-nums dark:text-neutral-500"
                aria-hidden="true"
              >
                {yTicks.map((tick) => (
                  <span key={tick}>{tick}</span>
                ))}
              </div>

              <div className="relative flex flex-1 flex-col">
                <div className="relative h-72 pb-7">
                  {/* Plot area */}
                  <div className="relative h-full w-full">
                    {/* Muted horizontal gridlines */}
                    <div
                      className="pointer-events-none absolute inset-0 flex flex-col justify-between"
                      aria-hidden="true"
                    >
                      <div className="border-t border-neutral-100 dark:border-neutral-800" />
                      <div className="border-t border-neutral-100 dark:border-neutral-800" />
                      <div className="border-t border-neutral-200 dark:border-neutral-800" />
                    </div>

                    {/* Dual-series smooth area & line SVG */}
                    <svg
                      viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                      preserveAspectRatio="none"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                    >
                      <defs>
                        <linearGradient
                          id={`${gradientId}-found`}
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="0%"
                            stopColor="#E5192D"
                            stopOpacity="0.18"
                          />
                          <stop
                            offset="100%"
                            stopColor="#E5192D"
                            stopOpacity="0"
                          />
                        </linearGradient>
                      </defs>

                      {foundAreaPath && (
                        <path
                          d={foundAreaPath}
                          fill={`url(#${gradientId}-found)`}
                        />
                      )}

                      {lostLinePath && (
                        <path
                          d={lostLinePath}
                          fill="none"
                          strokeWidth="2"
                          strokeDasharray="6 4"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                          className="stroke-neutral-400 dark:stroke-neutral-500"
                        />
                      )}

                      {foundLinePath && (
                        <path
                          d={foundLinePath}
                          fill="none"
                          stroke="#E5192D"
                          strokeWidth="2.25"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                    </svg>

                    {/* Active vertical crosshair */}
                    {hoveredBucketIndex >= 0 && trendBuckets.length > 0 && (
                      <div
                        aria-hidden="true"
                        style={{
                          left: `${((hoveredBucketIndex + 0.5) / trendBuckets.length) * 100}%`,
                        }}
                        className="pointer-events-none absolute inset-y-0 -translate-x-1/2 border-l border-dashed border-neutral-300 dark:border-neutral-700"
                      />
                    )}

                    {/* Circular data-point markers */}
                    <div
                      className="pointer-events-none absolute inset-0"
                      aria-hidden="true"
                    >
                      {trendBuckets.map((bucket, index) => {
                        const isHovered = hoveredBucketKey === bucket.key;
                        const xPct =
                          ((index + 0.5) / trendBuckets.length) * 100;
                        const foundBottomPct =
                          ((CHART_HEIGHT - (foundPoints[index]?.y ?? CHART_HEIGHT)) /
                            CHART_HEIGHT) *
                          100;
                        const lostBottomPct =
                          ((CHART_HEIGHT - (lostPoints[index]?.y ?? CHART_HEIGHT)) /
                            CHART_HEIGHT) *
                          100;

                        return (
                          <div key={bucket.key}>
                            <span
                              style={{
                                left: `${xPct}%`,
                                bottom: `${lostBottomPct}%`,
                              }}
                              className={`absolute -translate-x-1/2 translate-y-1/2 rounded-full bg-neutral-400 ring-2 ring-white transition-transform duration-150 dark:bg-neutral-500 dark:ring-neutral-900 ${
                                isHovered
                                  ? "h-2.5 w-2.5 scale-110"
                                  : "h-1.5 w-1.5"
                              }`}
                            />
                            <span
                              style={{
                                left: `${xPct}%`,
                                bottom: `${foundBottomPct}%`,
                              }}
                              className={`absolute -translate-x-1/2 translate-y-1/2 rounded-full bg-[#E5192D] ring-2 ring-white transition-transform duration-150 dark:ring-neutral-900 ${
                                isHovered
                                  ? "h-2.5 w-2.5 scale-110"
                                  : "h-1.5 w-1.5"
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>

                    {/* Floating hover tooltip */}
                    {hoveredBucket &&
                      hoveredBucketIndex >= 0 &&
                      trendBuckets.length > 0 && (() => {
                        const xPct =
                          ((hoveredBucketIndex + 0.5) / trendBuckets.length) *
                          100;
                        const alignClass =
                          xPct < 18
                            ? "translate-x-0"
                            : xPct > 82
                              ? "-translate-x-full"
                              : "-translate-x-1/2";
                        const total = hoveredBucket.found + hoveredBucket.lost;
                        return (
                          <div
                            role="status"
                            style={{ left: `${xPct}%` }}
                            className={`pointer-events-none absolute top-1 z-10 ${alignClass} rounded-lg border border-neutral-200 bg-white/95 px-3 py-2 text-xs shadow-sm backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-900/95`}
                          >
                            <p className="font-medium text-neutral-900 dark:text-neutral-100">
                              {hoveredBucket.label}
                            </p>
                            <div className="mt-1 flex items-center gap-3 whitespace-nowrap tabular-nums text-neutral-600 dark:text-neutral-300">
                              <span className="inline-flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-[#E5192D]" />
                                {hoveredBucket.found} found
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-neutral-400 dark:bg-neutral-500" />
                                {hoveredBucket.lost} lost
                              </span>
                              <span className="text-neutral-400 dark:text-neutral-500">
                                · {total} total
                              </span>
                            </div>
                          </div>
                        );
                      })()}

                    {/* Interactive hover/focus hit columns */}
                    <div
                      className="relative grid h-full"
                      style={{
                        gridTemplateColumns: `repeat(${trendBuckets.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {trendBuckets.map((bucket) => (
                        <button
                          key={bucket.key}
                          type="button"
                          onMouseEnter={() => setHoveredBucketKey(bucket.key)}
                          onMouseLeave={() => setHoveredBucketKey(null)}
                          onFocus={() => setHoveredBucketKey(bucket.key)}
                          onBlur={() => setHoveredBucketKey(null)}
                          aria-label={`${bucket.label}: ${bucket.found} found, ${bucket.lost} lost`}
                          className="h-full w-full cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
                        />
                      ))}
                    </div>
                  </div>

                  {/* X-axis labels */}
                  <div
                    className="mt-2 grid gap-1 text-center sm:gap-2"
                    style={{
                      gridTemplateColumns: `repeat(${trendBuckets.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {trendBuckets.map((bucket, index) => (
                      <span
                        key={bucket.key}
                        className={`truncate font-mono text-xs transition-colors duration-150 ${
                          index % 2 === 1 ? "hidden sm:block" : ""
                        } ${
                          hoveredBucketKey === bucket.key
                            ? "text-neutral-900 dark:text-neutral-100"
                            : "text-neutral-500 dark:text-neutral-400"
                        }`}
                      >
                        {bucket.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

      {/* Row 4: Top categories (Donut + Legend) + Campus hotspots (Stacked Horizontal Bars) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section
            aria-labelledby="top-categories-heading"
            className="flex flex-col rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:bg-neutral-900 dark:shadow-none sm:p-6 lg:col-span-6"
          >
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h2
                  id="top-categories-heading"
                  className="text-sm font-medium text-neutral-900 dark:text-neutral-100"
                >
                  Top categories
                </h2>
                <p className="mt-1 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                  Share of reported item types across {reports.length} reports
                </p>
              </div>
            </div>

            {topCategories.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  No categorized reports yet
                </p>
                <p className="mt-1 max-w-xs text-xs text-neutral-500 dark:text-neutral-400">
                  Category distribution appears once reports are submitted
                </p>
              </div>
            ) : (
              <div className="mt-6 flex flex-1 flex-col items-center gap-6 sm:flex-row sm:items-center">
                {/* Interactive Donut */}
                <div className="relative flex h-44 w-44 shrink-0 items-center justify-center">
                  <svg
                    viewBox="0 0 160 160"
                    className="h-full w-full -rotate-90"
                    role="img"
                    aria-label={`Category distribution across ${reports.length} reports`}
                  >
                    <circle
                      cx="80"
                      cy="80"
                      r={DONUT_RADIUS}
                      fill="none"
                      strokeWidth="18"
                      className="stroke-neutral-100 dark:stroke-neutral-800"
                    />
                    {donutSegments.map(({ row, swatch, segmentLength, offset }) => {
                      const isDimmed =
                        hoveredCategory !== null && hoveredCategory !== row.label;
                      const isActive = hoveredCategory === row.label;
                      return (
                        <circle
                          key={row.label}
                          cx="80"
                          cy="80"
                          r={DONUT_RADIUS}
                          fill="none"
                          strokeWidth={isActive ? 21 : 18}
                          strokeDasharray={`${segmentLength} ${DONUT_CIRCUMFERENCE}`}
                          strokeDashoffset={offset}
                          strokeLinecap="butt"
                          onMouseEnter={() => setHoveredCategory(row.label)}
                          onMouseLeave={() => setHoveredCategory(null)}
                          onClick={() =>
                            navigate(
                              `${paths.adminItems}?category=${encodeURIComponent(row.filterValue ?? row.label)}`,
                            )
                          }
                          className={`cursor-pointer transition-[opacity,stroke-width] duration-150 ${swatch.stroke} ${
                            isDimmed ? "opacity-25" : "opacity-100"
                          }`}
                        />
                      );
                    })}
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
                    <span className="text-2xl font-bold tracking-tight text-neutral-900 tabular-nums dark:text-neutral-100">
                      {activeCategory ? activeCategory.count : reports.length}
                    </span>
                    <span className="mt-0.5 max-w-[96px] truncate text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                      {activeCategory
                        ? `${activeCategory.share}% · ${activeCategory.label}`
                        : "Total reports"}
                    </span>
                  </div>
                </div>

                {/* Clickable Ranked Legend */}
                <ul className="w-full min-w-0 flex-1 space-y-1">
                  {donutSegments.map(({ row, swatch }) => {
                    const isActive = hoveredCategory === row.label;
                    const isDimmed =
                      hoveredCategory !== null && hoveredCategory !== row.label;
                    return (
                      <li key={row.label}>
                        <button
                          type="button"
                          onMouseEnter={() => setHoveredCategory(row.label)}
                          onMouseLeave={() => setHoveredCategory(null)}
                          onClick={() =>
                            navigate(
                              `${paths.adminItems}?category=${encodeURIComponent(row.filterValue ?? row.label)}`,
                            )
                          }
                          className={`group flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] ${
                            isActive
                              ? "bg-neutral-100/90 dark:bg-neutral-800/80"
                              : "hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                          } ${isDimmed ? "opacity-55" : "opacity-100"}`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${swatch.dot}`}
                              aria-hidden="true"
                            />
                            <span className="truncate font-medium text-neutral-800 dark:text-neutral-200">
                              {row.label}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                              {row.count}
                            </span>
                            <span className="w-9 text-right font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                              {row.share}%
                            </span>
                            <ArrowUpRight
                              className="h-3.5 w-3.5 text-neutral-300 transition-colors group-hover:text-neutral-700 dark:text-neutral-600 dark:group-hover:text-neutral-300"
                              aria-hidden="true"
                            />
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>

          <section
            aria-labelledby="campus-hotspots-heading"
            className="flex flex-col rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:bg-neutral-900 dark:shadow-none sm:p-6 lg:col-span-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2
                  id="campus-hotspots-heading"
                  className="text-sm font-medium text-neutral-900 dark:text-neutral-100"
                >
                  Campus hotspots
                </h2>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  Buildings with the most lost and found activity
                </p>
              </div>
              {topBuildings.length > 0 && (
                <div className="flex items-center gap-3 pt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-full bg-[#E5192D]"
                      aria-hidden="true"
                    />
                    Lost
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-full bg-emerald-500"
                      aria-hidden="true"
                    />
                    Found
                  </span>
                </div>
              )}
            </div>

            {topBuildings.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  No building hotspots yet
                </p>
                <p className="mt-1 max-w-xs text-xs text-neutral-500 dark:text-neutral-400">
                  Reports tagged with campus buildings rank here automatically
                </p>
              </div>
            ) : (
              <ol className="mt-5 space-y-2">
                {topBuildings.map((row, index) => {
                  const lostCount = row.lostCount ?? 0;
                  const foundCount = row.foundCount ?? 0;
                  const totalWidthPct = Math.max(
                    6,
                    Math.round((row.count / maxBuildingCount) * 100),
                  );
                  const lostPct =
                    row.count > 0 ? (lostCount / row.count) * 100 : 0;
                  const foundPct =
                    row.count > 0 ? (foundCount / row.count) * 100 : 0;

                  return (
                    <li key={row.label}>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `${paths.adminItems}?building=${encodeURIComponent(row.filterValue ?? row.label)}`,
                          )
                        }
                        title={`${row.label} — ${lostCount} lost, ${foundCount} found`}
                        className="group w-full cursor-pointer rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:hover:bg-neutral-800/60"
                      >
                        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs">
                          <div className="flex min-w-0 items-baseline gap-2.5">
                            <span className="w-4 shrink-0 font-mono text-[11px] text-neutral-400 tabular-nums dark:text-neutral-500">
                              {index + 1}
                            </span>
                            <span
                              className={`truncate ${
                                index === 0
                                  ? "font-semibold text-neutral-900 dark:text-neutral-100"
                                  : "font-medium text-neutral-700 dark:text-neutral-300"
                              }`}
                            >
                              {row.label}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2 tabular-nums">
                            <span className="hidden text-[11px] text-neutral-400 dark:text-neutral-500 sm:inline">
                              {lostCount}L · {foundCount}F
                            </span>
                            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                              {row.count}
                            </span>
                            <span className="w-9 text-right font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                              {row.share}%
                            </span>
                            <ArrowUpRight
                              className="h-3.5 w-3.5 text-neutral-300 transition-colors group-hover:text-neutral-700 dark:text-neutral-600 dark:group-hover:text-neutral-300"
                              aria-hidden="true"
                            />
                          </div>
                        </div>
                        <div className="ml-6.5 h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                          <div
                            className="flex h-full overflow-hidden rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            style={{ width: `${totalWidthPct}%` }}
                          >
                            {lostCount > 0 && (
                              <div
                                className="h-full bg-[#E5192D]"
                                style={{ width: `${lostPct}%` }}
                              />
                            )}
                            {foundCount > 0 && (
                              <div
                                className="h-full bg-emerald-500"
                                style={{ width: `${foundPct}%` }}
                              />
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
    </div>
  );
}
