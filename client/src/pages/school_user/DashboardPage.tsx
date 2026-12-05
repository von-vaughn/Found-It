import { useInfiniteItems } from "@/hooks/useItems";
import { useIsMobileView } from "@/hooks/useIsMobileView";
import { LoadMoreButton } from "@/components/LoadMoreButton";
import { formatCategoryLabel, useCategories } from "@/hooks/useCategories";
import { toClientItems } from "@/lib/itemAdapter";
import React, {
  useState,
  useRef,
  useEffect,
  useMemo,
  useLayoutEffect,
} from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { Driver } from "driver.js";
import { Sidebar } from "@/components/school_user/Sidebar";
import {
  discardSchoolSidebarExpanded,
} from "@/components/school_user/sidebarExpandedState";
import { Header } from "@/components/school_user/Header";
import { startSchoolUserTour } from "@/components/school_user/schoolUserTour";
import { ItemCard } from "@/components/school_user/ItemCard";
import { FadeIn } from "@/components/FadeIn";
import { StaggerGrid, StaggerItem } from "@/components/StaggerGridItem";
import { useAuth } from "@/context/useAuth";
import {
  applyAdvancedFilters,
  countActiveFilters,
  defaultFilters,
  type ItemFilters,
} from "@/components/school_user/itemFilters";
import { SearchX } from "lucide-react";
import { ITEM_CATEGORIES } from "@/data/itemCategories";
import { EMPTY_ITEMS } from "@/data/mockItems";

interface DashboardPageProps {
  filters: ItemFilters;
  onFiltersChange: (filters: ItemFilters) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  filters,
  onFiltersChange: setFilters,
}) => {
  // Only backend items are rendered; example JSON must never reach the grid.
  // Until the query settles, the skeleton below stands in for the feed.
  const {
    items: serverItems,
    isLoading: isItemsLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useInfiniteItems(undefined, 24);
  const visibleServerItems = useMemo(
    () => serverItems.filter((item) => !item.isHiddenByAccountStatus),
    [serverItems],
  );
  const items =
    visibleServerItems.length > 0
      ? toClientItems(visibleServerItems)
      : EMPTY_ITEMS;

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeNavTab, setActiveNavTab] = useState<string>("home");
  const [selectedCategory, setSelectedCategory] = useState<string>(
    () => searchParams.get("category") ?? "all",
  );
  const [visibleCategoryCount, setVisibleCategoryCount] = useState(0);
  const categoryRowRef = useRef<HTMLDivElement>(null);
  const categoryMeasureRef = useRef<HTMLDivElement>(null);
  const moreCategoryMeasureRef = useRef<HTMLButtonElement>(null);
  const [searchQuery, setSearchQuery] = useState(
    () => searchParams.get("q") ?? "",
  );
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const isMobileView = useIsMobileView();
  const { user, markTutorialSeen } = useAuth();
  const activeTourRef = useRef<Driver | null>(null);
  const autoTourStartedRef = useRef(false);
  const lastHandledTourIdRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      activeTourRef.current?.destroy();
      activeTourRef.current = null;
    };
  }, []);

  // Manual launch triggered from "Tutorial tour" in the profile dropdown.
  useEffect(() => {
    const startTour = (location.state as { startTour?: number } | null)
      ?.startTour;
    if (!startTour || lastHandledTourIdRef.current === startTour) return;

    const timer = window.setTimeout(() => {
      lastHandledTourIdRef.current = startTour;
      activeTourRef.current?.destroy();
      activeTourRef.current = startSchoolUserTour({
        onComplete: () => {
          activeTourRef.current = null;
        },
      });
      // Clear router state after starting so clearing state never cancels this timer.
      navigate(`${location.pathname}${location.search}`, {
        replace: true,
        state: null,
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [location.state, location.pathname, location.search, navigate]);

  // Auto-launch once on a school user's first login after items finish loading.
  useEffect(() => {
    if (
      autoTourStartedRef.current ||
      isItemsLoading ||
      user?.role !== "school_user" ||
      user.hasSeenTutorial !== false
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (autoTourStartedRef.current) return;
      autoTourStartedRef.current = true;
      void markTutorialSeen();
      activeTourRef.current?.destroy();
      activeTourRef.current = startSchoolUserTour({
        onComplete: () => {
          activeTourRef.current = null;
        },
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isItemsLoading, markTutorialSeen, user?.hasSeenTutorial, user?.role]);

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Keep the URL query in sync so feed search and category selection survive
  // client-side navigation (e.g. viewing an item detail and going back).
  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (searchQuery) next.set("q", searchQuery);
    else next.delete("q");
    if (selectedCategory && selectedCategory !== "all") {
      next.set("category", selectedCategory);
    } else {
      next.delete("category");
    }
    if (next.toString() === searchParams.toString()) return;
    setSearchParams(next, { replace: true });
  }, [searchQuery, selectedCategory, searchParams, setSearchParams]);

  const { data: serverCategories } = useCategories();
  const categories = useMemo(
    () => [
      { id: "all", label: "All" },
      ...(serverCategories
        ? serverCategories.map((category) => ({
            id: category.name,
            label: formatCategoryLabel(category.name),
          }))
        : ITEM_CATEGORIES),
    ],
    [serverCategories],
  );
  const visibleCategories = categories.slice(0, visibleCategoryCount);
  const hasHiddenSelectedCategory = filters.categories.some(
    (categoryId) =>
      !visibleCategories.some((category) => category.id === categoryId),
  );
  const selectedVisibleCategory = visibleCategories.find((category) =>
    filters.categories.includes(category.id),
  );
  const activeCategoryId =
    filters.categories.length > 0
      ? filters.categories.length > 1 || hasHiddenSelectedCategory
        ? "more"
        : (selectedVisibleCategory?.id ?? selectedCategory)
      : selectedCategory;

  useLayoutEffect(() => {
    const row = categoryRowRef.current;
    const measureRow = categoryMeasureRef.current;
    const moreButton = moreCategoryMeasureRef.current;
    if (!row || !measureRow || !moreButton) return;

    const updateVisibleCategoryCount = () => {
      const availableWidth = row.clientWidth;
      const categoryButtons = Array.from(measureRow.children).slice(
        0,
        categories.length,
      ) as HTMLElement[];
      const categoryWidths = categoryButtons.map(
        (button) => button.getBoundingClientRect().width,
      );
      const moreWidth = moreButton.getBoundingClientRect().width;
      const gap = Number.parseFloat(getComputedStyle(measureRow).columnGap) || 0;
      const allCategoriesWidth =
        categoryWidths.reduce((total, width) => total + width, 0) +
        gap * Math.max(0, categoryWidths.length - 1);

      if (allCategoriesWidth <= availableWidth) {
        setVisibleCategoryCount(categories.length);
        return;
      }

      let usedWidth = 0;
      let count = 0;
      for (const width of categoryWidths) {
        const nextWidth = usedWidth + (count > 0 ? gap : 0) + width;
        const widthWithMore = nextWidth + gap + moreWidth;
        if (widthWithMore > availableWidth) break;
        usedWidth = nextWidth;
        count += 1;
      }
      setVisibleCategoryCount(count);
    };

    updateVisibleCategoryCount();
    const observer = new ResizeObserver(updateVisibleCategoryCount);
    observer.observe(row);
    observer.observe(measureRow);
    return () => observer.disconnect();
  }, [categories.length]);

  // Filter items: search matches item name only; category comes from the
  // quick pills; type/building/color/date-time from the filters page.
  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const preFiltered = items.filter((item) => {
      if (item.isReturned) {
        return false;
      }
      if (item.type === "found" && item.isClaimed) {
        return false;
      }

      // Category filter
      if (
        filters.categories.length === 0 &&
        selectedCategory !== "all" &&
        item.category !== selectedCategory
      ) {
        return false;
      }

      // Item-name search (title only)
      if (query && !item.title.toLowerCase().includes(query)) {
        return false;
      }

      return true;
    });
    return applyAdvancedFilters(preFiltered, filters);
  }, [items, searchQuery, selectedCategory, filters]);

  const activeFilterCount = countActiveFilters(filters);

  return (
    <div className="min-h-screen bg-[#f7f7f8] dark:bg-neutral-950 flex selection:bg-[#E5192D] selection:text-white font-open-sans text-neutral-900 dark:text-neutral-100">
      {/* Left Sidebar */}
      <Sidebar
        activeTab={activeNavTab}
        onTabChange={(tab) => {
          if (tab === "claims") {
            navigate("/dashboard/claims");
            return;
          }
          // No route change happens here, so discard the hover flag the
          // sidebar just set — otherwise it would leak into a later
          // unrelated navigation (e.g. Dashboard -> Profile via header).
          discardSchoolSidebarExpanded();
          setActiveNavTab(tab);
        }}
        onOpenCreateModal={() => navigate("/dashboard/create")}
      />

      {/* Main Content Area */}
      <div className="sidebar-shift flex-1 min-w-0 ml-0 md:ml-20 flex flex-col min-h-screen pb-20 md:pb-0 transition-[margin] duration-300">
        {/* Top Header */}
        <Header
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchInputRef={searchInputRef}
          activeFilterCount={activeFilterCount}
          filters={filters}
          onFiltersChange={(nextFilters) => {
            if (nextFilters.categories.length > 0 && selectedCategory !== "all") {
              setSelectedCategory("all");
            }
            setFilters(nextFilters);
          }}
          onClearFilters={() => setFilters(defaultFilters)}
          filterResultCount={filteredItems.length}
          isFilterModalOpen={filterModalOpen}
          onFilterModalOpenChange={setFilterModalOpen}
        />

        {/* Dashboard Main Container */}
        <main className="flex-1 flex flex-col min-w-0 w-full max-w-[1440px] mx-auto bg-[#f7f7f8] dark:bg-neutral-950 px-4 sm:px-8 lg:px-12 pt-2 pb-5 space-y-5">
          <div className="@container notifications-shift flex-1 flex flex-col min-w-0 w-full space-y-5 transition-[margin,width] duration-300 ease-in-out">
           {/* Filter Pills and Tabs Bar */}

          <FadeIn delay={0.05} className="w-full min-w-0">
          <div
            ref={categoryRowRef}
            data-tour="school-categories"
            aria-label="Filter items by category"
            className="relative flex w-full max-w-full min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {visibleCategories.map((category) => {
              const Icon = "icon" in category ? category.icon : null;
              const isActive = activeCategoryId === category.id;
              return (
                <button
                  key={category.id}
                  onClick={() => {
                    if (category.id === "all") {
                      setSearchQuery("");
                      setSelectedCategory("all");
                      setFilters(defaultFilters);
                      return;
                    }
                    setSelectedCategory(category.id);
                    if (filters.categories.length > 0) {
                      setFilters({ ...filters, categories: [] });
                    }
                  }}
                  aria-pressed={isActive}
                  className={`grow shrink-0 basis-auto whitespace-nowrap px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 ${
                    isActive
                      ? "bg-[#E5192D] text-white"
                      : "bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                  }`}
                >
                  {Icon ? <Icon className="w-3.5 h-3.5 shrink-0" /> : null}
                  <span>{category.label}</span>
                </button>
              );
            })}
            {visibleCategoryCount < categories.length && (
              <button
                type="button"
                onClick={() => {
                  if (isMobileView) {
                    navigate("/dashboard/filters");
                    return;
                  }
                  setFilterModalOpen(true);
                }}
                aria-label="More category filters"
                aria-pressed={activeCategoryId === "more"}
                className={`ml-auto shrink-0 sticky right-0 whitespace-nowrap px-4 py-2 rounded-xl text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 inline-flex items-center gap-2 ${
                  activeCategoryId === "more"
                    ? "bg-[#E5192D] text-white"
                    : "bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100"
                }`}
              >
                <span>More</span>
              </button>
            )}
            <div
              ref={categoryMeasureRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 flex w-max flex-nowrap items-center gap-2 invisible"
            >
              {categories.map((category) => {
                const Icon = "icon" in category ? category.icon : null;
                return (
                  <button
                    key={category.id}
                    tabIndex={-1}
                    className="shrink-0 whitespace-nowrap px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2"
                  >
                    {Icon ? <Icon className="w-3.5 h-3.5" /> : null}
                    <span>{category.label}</span>
                  </button>
                );
              })}
              <button
                ref={moreCategoryMeasureRef}
                tabIndex={-1}
                className="shrink-0 whitespace-nowrap px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2"
              >
                <span>More</span>
              </button>
            </div>
          </div>
          </FadeIn>

          {/* Masonry Items Grid */}
          <div data-tour="school-feed" className="relative flex-1 flex flex-col">
          <div
            data-tour="school-feed-highlight"
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0"
          />
          {isItemsLoading ? (
            <DashboardGridSkeleton />
          ) : filteredItems.length > 0 ? (
            // Key includes the result-shaping state and data identity so
            // newly published cards remount instead of inheriting the
            // one-shot animation's finished hidden state.
            <>
            <StaggerGrid
              key={`${activeNavTab}-${selectedCategory}-${JSON.stringify(filters)}-${filteredItems.length}-${filteredItems[0]?.id ?? ""}`}
              className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 @5xl:grid-cols-4 gap-6 pb-6"
            >
              {filteredItems.map((item) => (
                <StaggerItem
                  key={item.id}
                  className="w-full min-w-0 [&>div]:h-full"
                >
                  <ItemCard
                    item={item}
                    onItemClick={(selected) =>
                      navigate(`/dashboard/items/${selected.id}`)
                    }
                  />
                </StaggerItem>
              ))}
            </StaggerGrid>
            <LoadMoreButton
              hasMore={Boolean(hasNextPage)}
              isLoading={isFetchingNextPage}
              onLoadMore={() => void fetchNextPage()}
              label="Load more items"
              className="pb-10"
            />
            </>
          ) : (
            <div className="flex-1 py-12 text-center flex flex-col items-center justify-center">
              <div className="w-16 h-16 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-400 dark:text-neutral-500 mb-4">
                <SearchX className="w-8 h-8 stroke-[1.5]" />
              </div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mb-1">
                No matching items found
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mb-4">
                Try another search or reset filters.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("all");
                    setFilters(defaultFilters);
                  }}
                  className="px-4 py-2 bg-[#E5192D] text-white rounded-xl text-xs font-semibold hover:bg-[#c81424] transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
                {hasNextPage && (
                  <LoadMoreButton
                    hasMore={Boolean(hasNextPage)}
                    isLoading={isFetchingNextPage}
                    onLoadMore={() => void fetchNextPage()}
                    label="Load more items"
                    compact
                    className="py-0"
                  />
                )}
              </div>
            </div>
          )}
          </div>
          </div>
        </main>
      </div>
    </div>
  );
};

const DashboardGridSkeleton: React.FC = () => (
  <div
    role="status"
    aria-label="Loading items"
    className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 @5xl:grid-cols-4 gap-6 pb-12"
  >
    {Array.from({ length: 8 }, (_, index) => (
      <div
        key={index}
        aria-hidden="true"
        className="overflow-hidden rounded-lg bg-white dark:bg-neutral-900"
      >
        <div className="aspect-[4/3] animate-pulse bg-neutral-100 dark:bg-neutral-800" />
        <div className="space-y-2 p-4">
          <div className="h-4 w-3/4 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
          <div className="h-3 w-1/2 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
          <div className="h-3 w-full animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
        </div>
      </div>
    ))}
  </div>
);

export default DashboardPage;
