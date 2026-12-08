import { useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import {
  getNotificationPollInterval,
  hasNotificationSummaryChanged,
  NOTIFICATION_STALE_TIME_MS,
} from "@/lib/notificationPolling";
import { isInfiniteData } from "@/lib/queryCache";
import {
  getNotificationSummary,
  listNotificationsPage,
  deleteNotification,
  deleteReadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type ListNotificationsPageResult,
  type NotificationSummary,
  type ServerNotification,
} from "@/services/notificationService";

export const notificationKeys = {
  all: ["notifications"] as const,
  summary: (userId?: string) =>
    [...notificationKeys.all, "summary", userId ?? "anonymous"] as const,
  infinitePrefix: (userId?: string) =>
    [...notificationKeys.all, "infinite", userId ?? "anonymous"] as const,
  infinite: (userId?: string, pageSize?: number) =>
    [...notificationKeys.infinitePrefix(userId), pageSize ?? 25] as const,
};

type NotificationSnapshot = Array<[QueryKey, unknown]>;

function snapshotUserNotifications(
  queryClient: QueryClient,
  userId?: string,
): NotificationSnapshot {
  return [
    ...queryClient.getQueriesData({
      queryKey: notificationKeys.summary(userId),
    }),
    ...queryClient.getQueriesData({
      queryKey: notificationKeys.infinitePrefix(userId),
    }),
  ];
}

function restoreUserNotifications(
  queryClient: QueryClient,
  snapshot: NotificationSnapshot | undefined,
) {
  if (!snapshot) return;
  for (const [key, data] of snapshot) {
    queryClient.setQueryData(key, data);
  }
}

function updateInfiniteNotifications(
  queryClient: QueryClient,
  userId: string | undefined,
  transform: (
    data: InfiniteData<ListNotificationsPageResult>,
  ) => InfiniteData<ListNotificationsPageResult>,
) {
  queryClient.setQueriesData<InfiniteData<ListNotificationsPageResult>>(
    { queryKey: notificationKeys.infinitePrefix(userId) },
    (current) =>
      isInfiniteData<ListNotificationsPageResult>(current)
        ? transform(current)
        : current,
  );
}

function updateNotificationSummary(
  queryClient: QueryClient,
  userId: string | undefined,
  transform: (current: NotificationSummary) => NotificationSummary,
) {
  queryClient.setQueryData<NotificationSummary>(
    notificationKeys.summary(userId),
    (current) => (current ? transform(current) : current),
  );
}

export function useNotificationSummary(options?: { enablePolling?: boolean }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const enablePolling = options?.enablePolling ?? true;

  const query = useQuery({
    queryKey: notificationKeys.summary(userId),
    queryFn: async () => {
      const summaryKey = notificationKeys.summary(userId);
      const previous = queryClient.getQueryData<NotificationSummary>(summaryKey);
      const next = await getNotificationSummary();

      if (hasNotificationSummaryChanged(previous, next)) {
        void queryClient.invalidateQueries({
          queryKey: notificationKeys.infinitePrefix(userId),
        });
      }

      return next;
    },
    enabled: Boolean(user),
    staleTime: NOTIFICATION_STALE_TIME_MS,
    refetchOnWindowFocus: true,
    refetchInterval: enablePolling
      ? (q) => getNotificationPollInterval(q.state.data)
      : false,
    refetchIntervalInBackground: false,
  });

  return {
    ...query,
    unreadCount: query.data?.unreadCount ?? 0,
    latestNotificationId: query.data?.latestNotificationId ?? null,
  };
}

export function useInfiniteNotifications(
  pageSize = 25,
  options?: { enabled?: boolean },
) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;

  const query = useInfiniteQuery({
    queryKey: notificationKeys.infinite(userId, pageSize),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const page = await listNotificationsPage({
        limit: pageSize,
        offset: pageParam,
      });
      if (pageParam === 0) {
        queryClient.setQueryData<NotificationSummary>(
          notificationKeys.summary(userId),
          {
            unreadCount: page.unreadCount,
            latestNotificationId: page.notifications[0]?.id ?? null,
          },
        );
      }
      return page;
    },
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.reduce((sum, page) => sum + page.notifications.length, 0);
    },
    enabled: Boolean(user) && (options?.enabled ?? true),
    staleTime: NOTIFICATION_STALE_TIME_MS,
    refetchOnWindowFocus: false,
  });

  const notifications = useMemo(() => {
    const deduped: ServerNotification[] = [];
    const seen = new Set<string>();
    for (const page of query.data?.pages ?? []) {
      for (const notification of page.notifications) {
        if (!seen.has(notification.id)) {
          seen.add(notification.id);
          deduped.push(notification);
        }
      }
    }
    return deduped;
  }, [query.data]);

  const unreadCount =
    query.data?.pages[0]?.unreadCount ??
    notifications.filter((notification) => !notification.isRead).length;

  return {
    ...query,
    notifications,
    unreadCount,
  };
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: markNotificationRead,
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      const snapshot = snapshotUserNotifications(queryClient, userId);

      let decrementedUnread = false;
      updateInfiniteNotifications(queryClient, userId, (current) => {
        const wasUnread = current.pages.some((page) =>
          page.notifications.some((n) => n.id === id && !n.isRead),
        );
        if (wasUnread) decrementedUnread = true;
        return {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            unreadCount: wasUnread
              ? Math.max(0, page.unreadCount - 1)
              : page.unreadCount,
            notifications: page.notifications.map((notification) =>
              notification.id === id
                ? { ...notification, isRead: true }
                : notification,
            ),
          })),
        };
      });
      if (decrementedUnread) {
        updateNotificationSummary(queryClient, userId, (current) => ({
          ...current,
          unreadCount: Math.max(0, current.unreadCount - 1),
        }));
      }

      return { snapshot };
    },
    onError: (_error, _id, context) => {
      restoreUserNotifications(queryClient, context?.snapshot);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: markAllNotificationsRead,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      const snapshot = snapshotUserNotifications(queryClient, userId);

      updateInfiniteNotifications(queryClient, userId, (current) => ({
        ...current,
        pages: current.pages.map((page) => ({
          ...page,
          unreadCount: 0,
          notifications: page.notifications.map((notification) => ({
            ...notification,
            isRead: true,
          })),
        })),
      }));
      updateNotificationSummary(queryClient, userId, (current) => ({
        ...current,
        unreadCount: 0,
      }));

      return { snapshot };
    },
    onError: (_error, _variables, context) => {
      restoreUserNotifications(queryClient, context?.snapshot);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

export function useDeleteNotification() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: deleteNotification,
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      const snapshot = snapshotUserNotifications(queryClient, userId);

      let decrementedUnread = false;
      let nextLatestId: string | null | undefined;
      updateInfiniteNotifications(queryClient, userId, (current) => {
        const wasUnread = current.pages.some((page) =>
          page.notifications.some((n) => n.id === id && !n.isRead),
        );
        if (wasUnread) decrementedUnread = true;
        const nextPages = current.pages.map((page) => ({
          ...page,
          unreadCount: wasUnread
            ? Math.max(0, page.unreadCount - 1)
            : page.unreadCount,
          notifications: page.notifications.filter(
            (notification) => notification.id !== id,
          ),
        }));
        nextLatestId = nextPages[0]?.notifications[0]?.id ?? null;
        return {
          ...current,
          pages: nextPages,
        };
      });
      updateNotificationSummary(queryClient, userId, (current) => ({
        unreadCount: decrementedUnread
          ? Math.max(0, current.unreadCount - 1)
          : current.unreadCount,
        latestNotificationId:
          nextLatestId !== undefined
            ? nextLatestId
            : current.latestNotificationId === id
              ? null
              : current.latestNotificationId,
      }));

      return { snapshot };
    },
    onError: (_error, _id, context) => {
      restoreUserNotifications(queryClient, context?.snapshot);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

export function useDeleteReadNotifications() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: deleteReadNotifications,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      const snapshot = snapshotUserNotifications(queryClient, userId);

      let nextLatestId: string | null | undefined;
      updateInfiniteNotifications(queryClient, userId, (current) => {
        const nextPages = current.pages.map((page) => ({
          ...page,
          notifications: page.notifications.filter(
            (notification) => !notification.isRead,
          ),
        }));
        nextLatestId = nextPages[0]?.notifications[0]?.id ?? null;
        return {
          ...current,
          pages: nextPages,
        };
      });
      if (nextLatestId !== undefined) {
        updateNotificationSummary(queryClient, userId, (current) => ({
          ...current,
          latestNotificationId: nextLatestId ?? null,
        }));
      }

      return { snapshot };
    },
    onError: (_error, _variables, context) => {
      restoreUserNotifications(queryClient, context?.snapshot);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}
