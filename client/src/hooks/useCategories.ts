import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";

export { formatCategoryLabel, isOtherCategory } from "@/lib/categoryLabel";

export interface Category {
  id: string;
  name: string;
}

interface CategoriesResponse {
  categories: Category[];
}

const categoryQueryKey = ["categories"] as const;

/** Fetches all categories from the server. */
async function fetchCategories(): Promise<Category[]> {
  const { data } = await api.get<CategoriesResponse>("/categories");
  return data.categories;
}

async function createCategory(name: string): Promise<Category> {
  const { data } = await api.post<{ category: Category }>("/categories", { name });
  return data.category;
}

async function deleteCategory(id: string): Promise<void> {
  await api.delete<{ message: string }>(`/categories/${id}`);
}

/** Helper to get a category UUID by slug, fetching if needed. */
export async function getCategoryUuid(slug: string): Promise<string | undefined> {
  const categories = await fetchCategories();
  const found = categories.find((c) => c.name.toLowerCase() === slug.toLowerCase());
  return found?.id;
}

/**
 * TanStack Query hook that fetches the category list once and caches it for
 * the lifetime of the session (staleTime: Infinity).
 */
export function useCategories() {
  return useQuery({
    queryKey: categoryQueryKey,
    queryFn: fetchCategories,
    staleTime: Infinity,
    retry: 1,
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createCategory,
    onSuccess: (created) => {
      queryClient.setQueryData<Category[]>(categoryQueryKey, (current) =>
        current
          ? [...current.filter((entry) => entry.id !== created.id), created]
          : [created],
      );
      queryClient.invalidateQueries({ queryKey: categoryQueryKey });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteCategory,
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: categoryQueryKey });
      const previous = queryClient.getQueryData<Category[]>(categoryQueryKey);
      queryClient.setQueryData<Category[]>(categoryQueryKey, (current) =>
        current?.filter((entry) => entry.id !== id),
      );
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(categoryQueryKey, context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: categoryQueryKey });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });
}

/**
 * Builds a slug → UUID lookup map from the categories array.
 * Returns `undefined` when categories haven't loaded yet.
 */
export function useCategoryMap(): Map<string, string> | undefined {
  const { data } = useCategories();
  return useMemo(
    () => (data ? new Map(data.map((c) => [c.name, c.id])) : undefined),
    [data],
  );
}
