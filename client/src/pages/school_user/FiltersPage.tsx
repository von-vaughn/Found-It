import React, { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { FilterPaletteBody } from "@/components/FilterPaletteBody";
import { Header } from "@/components/school_user/Header";
import { Sidebar } from "@/components/school_user/Sidebar";
import {
  applyAdvancedFilters,
  countActiveFilters,
  defaultFilters,
  type ItemFilters,
} from "@/components/school_user/itemFilters";
import { EMPTY_ITEMS } from "@/data/mockItems";
import { useItems } from "@/hooks/useItems";
import { toClientItems } from "@/lib/itemAdapter";

interface FiltersPageProps {
  filters: ItemFilters;
  onFiltersChange: (filters: ItemFilters) => void;
}

export const FiltersPage: React.FC<FiltersPageProps> = ({
  filters,
  onFiltersChange,
}) => {
  const navigate = useNavigate();
  const { data: serverItems } = useItems(undefined, { staleTime: 30_000 });
  const items = useMemo(() => {
    if (!serverItems) return EMPTY_ITEMS;
    return toClientItems(
      serverItems.filter((item) => !item.isHiddenByAccountStatus),
    ).filter(
      (item) => !item.isReturned && !(item.type === "found" && item.isClaimed),
    );
  }, [serverItems]);
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const resultCount = useMemo(
    () => applyAdvancedFilters(items, filters).length,
    [items, filters],
  );
  const activeFilterCount = countActiveFilters(filters);

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    navigate(
      query.trim()
        ? `/dashboard?q=${encodeURIComponent(query.trim())}`
        : "/dashboard",
      { replace: true },
    );
  };

  return (
    <div className="flex min-h-screen bg-[#f7f7f8] font-open-sans text-neutral-900 selection:bg-[#E5192D] selection:text-white dark:bg-neutral-950 dark:text-neutral-100">
      <Sidebar
        activeTab="home"
        onTabChange={(tab) => {
          if (tab === "home") navigate("/dashboard");
          if (tab === "claims") navigate("/dashboard/claims");
        }}
        onOpenCreateModal={() => navigate("/dashboard/create")}
      />

      <div
        className="sidebar-shift ml-0 flex min-h-screen min-w-0 flex-1 flex-col pb-20 md:pb-0 md:ml-20 transition-[margin] duration-300"
      >
        <div className="hidden md:block">
          <Header
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            searchInputRef={searchInputRef}
            activeFilterCount={countActiveFilters(filters)}
            filters={filters}
            onFiltersChange={onFiltersChange}
            onClearFilters={() => onFiltersChange(defaultFilters)}
            filterResultCount={resultCount}
          />
        </div>

        <div
          className="notifications-shift min-w-0 w-full flex-1 transition-[margin,width] duration-300 ease-in-out"
        >
          <main className="mx-auto w-full max-w-[720px] bg-[#f7f7f8] px-4 py-6 sm:px-6 lg:px-8 dark:bg-neutral-950">
            <button
              type="button"
              onClick={() =>
                window.history.length > 1
                  ? navigate(-1)
                  : navigate("/dashboard")
              }
              className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 md:hidden dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Go back
            </button>

            <header className="mt-2 mb-4">
              <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                Filters
              </h1>
              {activeFilterCount > 0 && (
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                  {activeFilterCount} active · {resultCount} matching{" "}
                  {resultCount === 1 ? "item" : "items"}
                </p>
              )}
            </header>

            <div className="pb-8">
              <FilterPaletteBody
                variant="page"
                active
                onClose={() => navigate("/dashboard")}
                items={items}
                filters={filters}
                onFiltersChange={onFiltersChange}
                onClearFilters={() => onFiltersChange(defaultFilters)}
                filterResultCount={resultCount}
              />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};

export default FiltersPage;
