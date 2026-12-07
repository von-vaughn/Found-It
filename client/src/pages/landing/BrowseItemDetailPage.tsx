import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { ItemCard } from "@/components/school_user/ItemCard";
import { FadeIn } from "@/components/FadeIn";
import { StaggerGrid, StaggerItem } from "@/components/StaggerGridItem";
import { selectRelatedItems } from "@/components/school_user/relatedItems";
import { formatCategoryLabel } from "@/hooks/useCategories";
import { ColorValue } from "@/components/ColorPickerField";
import { NoItemImage } from "@/components/NoItemImage";
import { useItemDetail, useItems } from "@/hooks/useItems";
import { toClientItem, toClientItems } from "@/lib/itemAdapter";
import { parseItemEventDate } from "@/lib/date";
import { paths } from "@/routes/paths";

export const BrowseItemDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const handleGoBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(paths.browse);
    }
  };

  const { data: serverItem, isLoading: isItemLoading } = useItemDetail(
    id ?? "",
  );
  const { data: serverItems } = useItems(undefined, {
    staleTime: 30_000,
    retry: 1,
  });

  const item = useMemo(
    () => (serverItem ? toClientItem(serverItem) : undefined),
    [serverItem],
  );

  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  const [prevId, setPrevId] = useState(id);
  if (id !== prevId) {
    setPrevId(id);
    setSelectedImageIndex(0);
  }

  const apiItems = useMemo(
    () =>
      serverItems
        ? toClientItems(
            serverItems.filter((entry) => !entry.isHiddenByAccountStatus),
          )
        : [],
    [serverItems],
  );

  const { targetType: relatedTargetType, items: relatedItems } = useMemo(() => {
    if (!item) return { targetType: "found" as const, items: [] };
    return selectRelatedItems({
      currentItem: item,
      candidates: apiItems,
      isOwnItem: false,
      viewerId: undefined,
    });
  }, [apiItems, item]);

  if (isItemLoading && !item) {
    return (
      <div className="flex-1 bg-[#f7f7f8] dark:bg-neutral-950 flex flex-col font-open-sans text-neutral-900 dark:text-neutral-100">
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-neutral-300 border-t-[#E5192D]" />
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="flex-1 bg-[#f7f7f8] dark:bg-neutral-950 flex flex-col font-open-sans text-neutral-900 dark:text-neutral-100">
        <div className="flex flex-1 items-center justify-center px-8 py-16">
          <FadeIn>
            <main className="max-w-sm text-center">
              <h1 className="text-lg font-extrabold text-neutral-900 dark:text-neutral-100 text-balance">
                Item not found
              </h1>
              <p className="mt-2 break-words text-sm text-neutral-500 dark:text-neutral-400">
                The item you are looking for may have been removed or the link
                is incorrect.
              </p>
              <button
                type="button"
                onClick={handleGoBack}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Go back
              </button>
            </main>
          </FadeIn>
        </div>
      </div>
    );
  }

  const isLost = item.type === "lost";
  const { eventDate, hasTime } = parseItemEventDate(item.dateTime, item.date);
  const itemDate = eventDate
    ? new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" }).format(
        eventDate,
      )
    : null;
  const itemTime =
    eventDate && hasTime
      ? new Intl.DateTimeFormat("en-PH", { timeStyle: "short" }).format(
          eventDate,
        )
      : null;
  const galleryImages =
    item.images && item.images.length > 0
      ? item.images
      : item.image
        ? [item.image]
        : [];
  const activeHeroImage =
    galleryImages[selectedImageIndex] ?? galleryImages[0] ?? "";

  return (
    <div className="flex-1 bg-[#f7f7f8] dark:bg-neutral-950 flex flex-col font-open-sans text-neutral-900 dark:text-neutral-100 selection:bg-[#E5192D] selection:text-white">
      <div className="flex-1 min-w-0 w-full max-w-7xl mx-auto bg-[#f7f7f8] dark:bg-neutral-950 px-4 sm:px-6 lg:px-8">
        <div className="min-w-0 w-full">
          {/* Detail actions row */}
          <FadeIn key={`actions-${item.id}`}>
            <div className="pt-4 flex items-center justify-between w-full">
              <button
                type="button"
                onClick={handleGoBack}
                className="-ml-3 inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Go back
              </button>
            </div>
          </FadeIn>

          <main
            id="item-detail-main"
            className="min-w-0 w-full py-6 space-y-6"
          >
            {/* Hero: picture left, details right (no enclosing card) */}
            <div className="grid gap-8 md:grid-cols-2 md:items-start">
              {/* Hero image — fixed frame so every item measures the same */}
              <FadeIn
                key={`hero-${item.id}`}
                delay={0.04}
                className="min-w-0 space-y-3"
              >
                {activeHeroImage ? (
                  <div className="relative aspect-[4/3] max-h-[560px] w-full overflow-hidden rounded-3xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-800">
                    <img
                      src={activeHeroImage}
                      alt={item.title}
                      width={1200}
                      height={900}
                      fetchPriority="high"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <NoItemImage
                    title="No image attached to this report."
                    className="aspect-[4/3] max-h-[560px] w-full rounded-3xl"
                  />
                )}
                {galleryImages.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {galleryImages.map((imgUrl, index) => (
                      <button
                        key={`${imgUrl}-${index}`}
                        type="button"
                        onClick={() => setSelectedImageIndex(index)}
                        aria-label={`View photo ${index + 1}`}
                        className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition cursor-pointer ${
                          index === selectedImageIndex
                            ? "border-[#E5192D]"
                            : "border-transparent opacity-70 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={imgUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </FadeIn>

              {/* Details (not in a card) */}
              <FadeIn
                key={`details-${item.id}`}
                delay={0.08}
                className="min-w-0"
              >
                <article className="min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="min-w-0 flex-1">
                      <h1 className="truncate text-xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                        {item.title}
                      </h1>
                      <p className="truncate text-xs text-neutral-400 dark:text-neutral-500">
                        {item.timeAgo}
                      </p>
                    </div>
                    {(item.isClaimed || item.isReturned) && (
                      <span className="shrink-0 inline-flex h-10 items-center justify-center rounded-full bg-neutral-100 px-4 text-xs font-bold text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400">
                        {isLost ? "Already returned" : "Already claimed"}
                      </span>
                    )}
                  </div>

                  <p className="mt-6 text-[11px] font-extrabold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
                    {isLost ? "Lost item report" : "Found item report"}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 break-words">
                    {item.description}
                  </p>
                  <dl className="mt-5 grid grid-cols-1 gap-x-6 border-y border-neutral-200/80 dark:border-neutral-800 text-xs sm:grid-cols-2">
                    {item.color && (
                      <div className="min-w-0 py-3">
                        <dt className="font-bold text-neutral-900 dark:text-neutral-100">
                          Primary color
                        </dt>
                        <dd className="mt-1 text-neutral-500 dark:text-neutral-400">
                          <ColorValue value={item.color} />
                        </dd>
                      </div>
                    )}
                    <div className="min-w-0 py-3">
                      <dt className="font-bold text-neutral-900 dark:text-neutral-100">
                        Specific location
                      </dt>
                      <dd className="mt-1 break-words text-neutral-500 dark:text-neutral-400">
                        {item.location}
                      </dd>
                    </div>
                    <div className="min-w-0 py-3">
                      <dt className="font-bold text-neutral-900 dark:text-neutral-100">
                        Building
                      </dt>
                      <dd className="mt-1 break-words text-neutral-500 dark:text-neutral-400">
                        {item.building?.trim() || "Not provided"}
                      </dd>
                    </div>
                    <div className="min-w-0 py-3">
                      <dt className="font-bold text-neutral-900 dark:text-neutral-100">
                        {isLost ? "Date lost" : "Date found"}
                      </dt>
                      <dd className="mt-1 text-neutral-500 dark:text-neutral-400">
                        {itemDate ?? "Not provided"}
                      </dd>
                    </div>
                    <div className="min-w-0 py-3">
                      <dt className="font-bold text-neutral-900 dark:text-neutral-100">
                        {isLost ? "Time lost" : "Time found"}
                      </dt>
                      <dd className="mt-1 text-neutral-500 dark:text-neutral-400">
                        {itemTime ?? "Not provided"}
                      </dd>
                    </div>
                    <div className="min-w-0 py-3">
                      <dt className="font-bold text-neutral-900 dark:text-neutral-100">
                        Category
                      </dt>
                      <dd className="mt-1 text-neutral-500 dark:text-neutral-400">
                        {formatCategoryLabel(item.category, item.customCategory)}
                      </dd>
                    </div>
                  </dl>
                </article>
              </FadeIn>
            </div>

            {/* Related posts */}
            {relatedItems.length > 0 && (
              <FadeIn key={`related-${item.id}`} delay={0.14}>
                <section aria-labelledby="related-heading">
                  <h2
                    id="related-heading"
                    className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100 text-balance"
                  >
                    Related {relatedTargetType}{" "}
                    {formatCategoryLabel(item.category).toLowerCase()} reports
                  </h2>
                  <StaggerGrid
                    key={`related-grid-${item.id}`}
                    className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
                  >
                    {relatedItems.map((related) => (
                      <StaggerItem key={related.id}>
                        <ItemCard
                          item={related}
                          showActionLabel={false}
                          onItemClick={(selected) =>
                            navigate(`/browse/${selected.id}`)
                          }
                        />
                      </StaggerItem>
                    ))}
                  </StaggerGrid>
                </section>
              </FadeIn>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
