import { useCallback, useMemo, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Menu } from "lucide-react";
import toast from "react-hot-toast";
import { FadeIn } from "@/components/FadeIn";
import { useAuth } from "@/context/useAuth";
import {
  AdminSidebar,
  type AdminNotification,
} from "@/components/admin/AdminSidebar";
import { navigationFor } from "@/components/admin/adminData";
import type { AdminSection } from "@/components/admin/types";
import {
  useDeleteReadNotifications,
  useDeleteNotification,
  useInfiniteNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationSummary,
} from "@/hooks/useNotifications";
import {
  formatNotificationTime,
  notificationStatusLabel,
} from "@/services/notificationService";
import { paths } from "@/routes/paths";
import { adminSectionPaths } from "./sectionPaths";

function resolveAdminSection(pathname: string): AdminSection {
  if (pathname === paths.adminItemsNew) return "post";
  if (pathname.startsWith(paths.adminItems)) return "items";
  if (pathname.startsWith(paths.adminReported)) return "reported";
  if (
    pathname.startsWith(paths.adminClaims) ||
    pathname.startsWith(paths.adminReturns)
  ) {
    return "claims";
  }
  if (pathname.startsWith(paths.adminWalkIn)) return "walkin";
  if (pathname.startsWith(paths.adminUsers)) return "users";
  if (pathname.startsWith(paths.adminAudit)) return "audit";
  return "overview";
}

export function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const activeSection = resolveAdminSection(location.pathname);
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  // Store the path the drawer was opened on so any navigation closes it
  // without a state-syncing effect.
  const [mobileNavPath, setMobileNavPath] = useState<string | null>(null);
  const mobileNavOpen = mobileNavPath === location.pathname;
  const openMobileNav = useCallback(
    () => setMobileNavPath(location.pathname),
    [location.pathname],
  );
  const closeMobileNav = useCallback(() => setMobileNavPath(null), []);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { unreadCount: summaryUnreadCount } = useNotificationSummary({
    scope: "admin",
  });
  const {
    notifications: serverNotifications,
    unreadCount: listUnreadCount,
    isLoading: isLoadingNotifications,
  } = useInfiniteNotifications(100, {
    enabled: notificationsOpen,
    scope: "admin",
  });
  const unreadCount =
    notificationsOpen && !isLoadingNotifications
      ? listUnreadCount
      : summaryUnreadCount;
  const deleteReadNotifications = useDeleteReadNotifications("admin");
  const deleteNotification = useDeleteNotification("admin");
  const markNotificationRead = useMarkNotificationRead("admin");
  const markAllNotificationsRead = useMarkAllNotificationsRead("admin");

  const notifications = useMemo(
    () =>
      serverNotifications.map((notification) => ({
          id: notification.id,
          title: notification.title,
          description: notification.message,
          time: formatNotificationTime(notification.createdAt),
          requestId: notification.requestId,
          kind: notification.kind,
          status: notificationStatusLabel(notification.event),
          read: notification.isRead,
        })),
    [serverNotifications],
  );

  const handleNotificationSelect = (notification: AdminNotification) => {
    if (!notification.read) {
      markNotificationRead.mutate(notification.id, {
        onError: () =>
          toast.error("Could not update this notification. Please try again."),
      });
    }
    if (notification.kind === "account") {
      navigate(adminSectionPaths.overview);
      return;
    }
    if (notification.kind === "flag") {
      navigate(adminSectionPaths.reported);
      return;
    }
    if (notification.kind === "item") {
      navigate(adminSectionPaths.items);
      return;
    }
    if (notification.kind === "claim") {
      navigate(
        notification.requestId
          ? `${paths.adminClaims}/${encodeURIComponent(notification.requestId)}`
          : paths.adminClaims,
      );
      return;
    }
    navigate(
      notification.requestId
        ? `${paths.adminReturns}/${encodeURIComponent(notification.requestId)}`
        : `${paths.adminClaims}?tab=returns`,
    );
  };

  return (
    <div className="min-h-screen bg-[#f7f7f8] dark:bg-neutral-950 font-open-sans text-neutral-900 dark:text-neutral-100 selection:bg-[#E5192D] selection:text-white">
      <AdminSidebar
        activeSection={activeSection}
        navigation={navigationFor(isAdmin)}
        notifications={notifications}
        unreadCount={unreadCount}
        mobileOpen={mobileNavOpen}
        onMobileClose={closeMobileNav}
        onSectionChange={(newSection: AdminSection) => {
          closeMobileNav();
          navigate(adminSectionPaths[newSection]);
        }}
        onNotificationSelect={handleNotificationSelect}
        onClearNotification={(notificationId) =>
          deleteNotification.mutate(notificationId, {
            onError: () =>
              toast.error("Could not clear this notification. Please try again."),
          })
        }
        onClearAllRead={() =>
          deleteReadNotifications.mutate(undefined, {
            onSuccess: () => toast.success("Read notifications cleared."),
            onError: () =>
              toast.error("Could not clear read notifications. Please try again."),
          })
        }
        onMarkAllRead={() =>
          markAllNotificationsRead.mutate(undefined, {
            onSuccess: () =>
              toast.success("All notifications marked as read."),
            onError: () =>
              toast.error(
                "Could not update notifications. Please try again.",
              ),
          })
        }
        isMarkingAllRead={markAllNotificationsRead.isPending}
        isClearingAllRead={deleteReadNotifications.isPending}
        isLoadingNotifications={isLoadingNotifications}
        onNotificationsOpenChange={setNotificationsOpen}
      />

      <div
        className={`sidebar-shift min-h-screen min-w-0 transition-[margin] duration-300 ease-in-out ${
          activeSection === "post" ? "flex flex-col md:ml-20" : "md:ml-20"
        }`}
      >
        {/* Mobile top bar: hamburger opens the navigation drawer. */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-neutral-200/80 bg-[#f7f7f8]/95 px-2 backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-950/95 md:hidden">
          <button
            type="button"
            onClick={openMobileNav}
            aria-label="Open navigation menu"
            aria-expanded={mobileNavOpen}
            aria-controls="admin-mobile-nav"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-neutral-700 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <Link
            to="/admin"
            aria-label="FoundIt dashboard"
            className="flex min-w-0 items-center gap-2 rounded-lg px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
          >
            <img
              src="/logo.webp"
              alt=""
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-lg object-contain"
            />
            <span className="truncate font-sans text-lg font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
              Found<span className="text-[#E5192D]">It</span>
            </span>
          </Link>
        </header>

        <main
          id="admin-main"
          className={
            activeSection === "post"
              ? "notifications-shift mx-auto min-w-0 w-full max-w-[1440px] flex-1 px-4 py-6 transition-[margin,width] duration-300 sm:px-8 sm:py-8 lg:px-12"
              : "notifications-shift min-w-0 w-full px-4 py-6 transition-[margin,width] duration-300 sm:px-6 lg:px-8 lg:py-8"
          }
        >
          <a
            href="#admin-main"
            className="sr-only focus:not-sr-only focus:mb-4 focus:inline-flex focus:rounded-md focus:bg-neutral-900 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
          >
            Skip to main content
          </a>

          <FadeIn key={activeSection} y={8} duration={0.3} delay={0}>
            <Outlet />
          </FadeIn>
        </main>
      </div>
    </div>
  );
}
