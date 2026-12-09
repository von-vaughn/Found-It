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
  type NotificationScope,
  type NotificationSummary,
  type ServerNotification,
} from "@/services/notificationService";

export const notificationKeys = {
  all: ["notifications"] as const,
  summary: (userId?: string, scope: NotificationScope = "user") =>
    [...notificationKeys.all, "summary", userId ?? "anonymous", scope] as const,
  infinitePrefix: (userId?: string, scope: NotificationScope = "user") =>
    [...notificationKeys.all, "infinite", userId ?? "anonymous", scope] as const,
  infinite: (
    userId?: string,
    pageSize?: number,
    scope: NotificationScope = "user",
  ) =>
    [...notificationKeys.infinitePrefix(userId, scope), pageSize ?? 25] as const,
};

type NotificationSnapshot = Array<[QueryKey, unknown]>;

function snapshotUserNotifications(
  queryClient: QueryClient,
  userId?: string,
  scope: NotificationScope = "user",
): NotificationSnapshot {
  return [
    ...queryClient.getQueriesData({
      queryKey: notificationKeys.summary(userId, scope),
    }),
    ...queryClient.getQueriesData({
      queryKey: notificationKeys.infinitePrefix(userId, scope),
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
  scope: NotificationScope,
  transform: (
    data: InfiniteData<ListNotificationsPageResult>,
  ) => InfiniteData<ListNotificationsPageResult>,
) {
  queryClient.setQueriesData<InfiniteData<ListNotificationsPageResult>>(
    { queryKey: notificationKeys.infinitePrefix(userId, scope) },
    (current) =>
      isInfiniteData<ListNotificationsPageResult>(current)
        ? transform(current)
        : current,
  );
}

function updateNotificationSummary(
  queryClient: QueryClient,
  userId: string | undefined,
  scope: NotificationScope,
  transform: (current: NotificationSummary) => NotificationSummary,
) {
  queryClient.setQueryData<NotificationSummary>(
    notificationKeys.summary(userId, scope),
    (current) => (current ? transform(current) : current),
  );
}

export function useNotificationSummary(options?: {
  enablePolling?: boolean;
  scope?: NotificationScope;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const scope = options?.scope ?? "user";
  const enablePolling = options?.enablePolling ?? true;

  const query = useQuery({
    queryKey: notificationKeys.summary(userId, scope),
    queryFn: async () => {
      const summaryKey = notificationKeys.summary(userId, scope);
      const previous = queryClient.getQueryData<NotificationSummary>(summaryKey);
      const next = await getNotificationSummary(scope);

      if (hasNotificationSummaryChanged(previous, next)) {
        void queryClient.invalidateQueries({
          queryKey: notificationKeys.infinitePrefix(userId, scope),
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
  options?: { enabled?: boolean; scope?: NotificationScope },
) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const scope = options?.scope ?? "user";

  const query = useInfiniteQuery({
    queryKey: notificationKeys.infinite(userId, pageSize, scope),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const page = await listNotificationsPage({
        limit: pageSize,
        offset: pageParam,
        scope,
      });
      if (pageParam === 0) {
        queryClient.setQueryData<NotificationSummary>(
          notificationKeys.summary(userId, scope),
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

export function useMarkNotificationRead(scope: NotificationScope = "user") {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: markNotificationRead,
    onMutate: async (id) => {
      await queryClient.cancelQueries({
        queryKey: notificationKeys.summary(userId, scope),
      });
      await queryClient.cancelQueries({
        queryKey: notificationKeys.infinitePrefix(userId, scope),
      });
      const snapshot = snapshotUserNotifications(queryClient, userId, scope);

      let decrementedUnread = false;
      updateInfiniteNotifications(queryClient, userId, scope, (current) => {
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
        updateNotificationSummary(queryClient, userId, scope, (current) => ({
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
      queryClient.invalidateQueries({
        queryKey: notificationKeys.summary(userId, scope),
      });
      queryClient.invalidateQueries({
        queryKey: notificationKeys.infinitePrefix(userId, scope),
      });
    },
  });
}

export function useMarkAllNotificationsRead(scope: NotificationScope = "user") {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: () => markAllNotificationsRead(scope),
    onMutate: async () => {
      await queryClient.cancelQueries({
        queryKey: notificationKeys.summary(userId, scope),
      });
      await queryClient.cancelQueries({
        queryKey: notificationKeys.infinitePrefix(userId, scope),
      });
      const snapshot = snapshotUserNotifications(queryClient, userId, scope);

      updateInfiniteNotifications(queryClient, userId, scope, (current) => ({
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
      updateNotificationSummary(queryClient, userId, scope, (current) => ({
        ...current,
        unreadCount: 0,
      }));

      return { snapshot };
    },
    onError: (_error, _variables, context) => {
      restoreUserNotifications(queryClient, context?.snapshot);
    },
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: notificationKeys.summary(userId, scope),
      });
      queryClient.invalidateQueries({
        queryKey: notificationKeys.infinitePrefix(userId, scope),
      });
    },
  });
}

export function useDeleteNotification(scope: NotificationScope = "user") {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: deleteNotification,
    onMutate: async (id) => {
      await queryClient.cancelQueries({
        queryKey: notificationKeys.summary(userId, scope),
      });
      await queryClient.cancelQueries({
        queryKey: notificationKeys.infinitePrefix(userId, scope),
      });
      const snapshot = snapshotUserNotifications(queryClient, userId, scope);

      let decrementedUnread = false;
      let nextLatestId: string | null | undefined;
      updateInfiniteNotifications(queryClient, userId, scope, (current) => {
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
      updateNotificationSummary(queryClient, userId, scope, (current) => ({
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
      queryClient.invalidateQueries({
        queryKey: notificationKeys.summary(userId, scope),
      });
      queryClient.invalidateQueries({
        queryKey: notificationKeys.infinitePrefix(userId, scope),
      });
    },
  });
}

export function useDeleteReadNotifications(scope: NotificationScope = "user") {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: () => deleteReadNotifications(scope),
    onMutate: async () => {
      await queryClient.cancelQueries({
        queryKey: notificationKeys.summary(userId, scope),
      });
      await queryClient.cancelQueries({
        queryKey: notificationKeys.infinitePrefix(userId, scope),
      });
      const snapshot = snapshotUserNotifications(queryClient, userId, scope);

      let nextLatestId: string | null | undefined;
      updateInfiniteNotifications(queryClient, userId, scope, (current) => {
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
        updateNotificationSummary(queryClient, userId, scope, (current) => ({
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
      queryClient.invalidateQueries({
        queryKey: notificationKeys.summary(userId, scope),
      });
      queryClient.invalidateQueries({
        queryKey: notificationKeys.infinitePrefix(userId, scope),
      });
    },
  });
}
