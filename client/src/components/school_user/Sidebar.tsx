import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowLeftRight,
  ClipboardList,
  Compass,
  Home,
  LogOut,
  Moon,
  PlusCircle,
  Bell,
  Sun,
  User as UserIcon,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "@/context/useAuth";
import { useTheme } from "@/context/useTheme";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { LoadMoreButton } from "@/components/LoadMoreButton";
import {
  rememberSchoolSidebarExpanded,
  takeSchoolSidebarExpanded,
} from "./sidebarExpandedState";
import {
  useDeleteReadNotifications,
  useDeleteNotification,
  useInfiniteNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
} from "@/hooks/useNotifications";
import {
  formatNotificationTime,
  notificationStatusLabel,
} from "@/services/notificationService";

interface SidebarProps {
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  onOpenCreateModal?: () => void;
  hideMobileNav?: boolean;
}

function SchoolAccountMenu({
  labelsVisible,
  active,
  onOpenMenu,
}: {
  labelsVisible: boolean;
  active: boolean;
  onOpenMenu?: () => void;
}) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const name = user?.name || "Campus User";
  const email = user?.email || "";
  const customAvatar = !avatarFailed ? user?.avatar : undefined;

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        data-tour="school-profile-menu"
        onClick={() => {
          const next = !open;
          if (next) onOpenMenu?.();
          setOpen(next);
        }}
        aria-label="Open profile menu"
        aria-expanded={open}
        aria-controls="account-profile-dropdown"
        title={labelsVisible ? undefined : name}
        className={`group relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
          active
            ? "text-[#E5192D]"
            : "text-neutral-700 hover:bg-neutral-100/80 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        }`}
      >
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-neutral-100 dark:bg-neutral-800 ${
            active
              ? "border-[#E5192D]"
              : "border-neutral-200 dark:border-neutral-800"
          }`}
        >
          {customAvatar ? (
            <img
              src={customAvatar}
              alt=""
              className="h-full w-full object-cover"
              onError={() => setAvatarFailed(true)}
            />
          ) : (
            <UserIcon className="h-4 w-4 text-neutral-500 dark:text-neutral-400" aria-hidden="true" />
          )}
        </span>
        <span
          aria-hidden="true"
          className={`absolute left-full ml-3 whitespace-nowrap text-left text-sm font-semibold transition-opacity duration-200 ${
            labelsVisible ? "opacity-100" : "opacity-0"
          }`}
        >
          {name}
        </span>
      </button>

      {open && (
        <div
          id="account-profile-dropdown"
          role="menu"
          aria-label="Account"
          className="absolute bottom-full left-0 z-50 mb-2 w-56 rounded-2xl border border-neutral-100 bg-white p-2 shadow-xl animate-in fade-in zoom-in-95 duration-150 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div className="mb-1 border-b border-neutral-100 px-3 py-2 dark:border-neutral-800">
            <p className="truncate text-xs font-bold text-neutral-900 dark:text-neutral-100">
              {name}
            </p>
            <p className="truncate text-[11px] text-neutral-400 dark:text-neutral-500">
              {email}
            </p>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              rememberSchoolSidebarExpanded(
                menuRef.current?.closest("aside")?.matches(":hover") ?? false,
              );
              navigate("/dashboard/profile");
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <UserIcon className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
            Profile
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate("/dashboard", { state: { startTour: Date.now() } });
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <Compass className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
            Tutorial tour
          </button>

          {(user?.role === "staff" || user?.role === "admin") && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigate("/admin");
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              <ArrowLeftRight
                className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400"
                aria-hidden="true"
              />
              {user.role === "admin" ? "Switch to Admin" : "Switch to Staff"}
            </button>
          )}

          <button
            type="button"
            role="switch"
            aria-checked={theme === "dark"}
            aria-label="Dark mode"
            onClick={toggleTheme}
            className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <span className="flex items-center gap-2.5">
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" aria-hidden="true" />
              )}
              Dark mode
            </span>
            <span
              aria-hidden="true"
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${
                theme === "dark" ? "bg-[#E5192D]" : "bg-neutral-200 dark:bg-neutral-700"
              }`}
            >
              <span
                className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${
                  theme === "dark" ? "translate-x-4" : "translate-x-0"
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate("/");
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-bold text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab = "home",
  onTabChange,
  onOpenCreateModal,
  hideMobileNav = false,
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [mobileAvatarFailed, setMobileAvatarFailed] = useState(false);
  const {
    notifications,
    unreadCount,
    hasNextPage: hasMoreNotifications,
    isFetchingNextPage: isFetchingMoreNotifications,
    fetchNextPage: fetchMoreNotifications,
  } = useInfiniteNotifications(25);
  const deleteReadNotifications = useDeleteReadNotifications();
  const deleteNotification = useDeleteNotification();
  const markAllNotificationsRead = useMarkAllNotificationsRead();
  const markNotificationRead = useMarkNotificationRead();
  const asideRef = useRef<HTMLElement>(null);
  const notificationsPanelRef = useRef<HTMLElement>(null);
  const notificationsButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNotificationsButtonRef = useRef<HTMLButtonElement>(null);
  const [panelStartX, setPanelStartX] = useState(0);
  const [expanded, setExpanded] = useState<boolean>(() =>
    takeSchoolSidebarExpanded(),
  );
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [collapsedWidth, setCollapsedWidth] = useState(() =>
    window.matchMedia("(min-width: 768px)").matches ? 80 : 64,
  );
  const [isDesktop, setIsDesktop] = useState(() =>
    window.matchMedia("(min-width: 768px)").matches,
  );

  const selectNotification = (notification: (typeof notifications)[number]) => {
    if (!notification.isRead) {
      markNotificationRead.mutate(notification.id, {
        onError: () =>
          toast.error("Could not update this notification. Please try again."),
      });
    }
    setNotificationsOpen(false);
    if (notification.itemId) {
      navigate(`/dashboard/items/${notification.itemId}`);
    }
  };

  // When navigation remounts the sidebar (e.g. Profile -> Dashboard via the
  // home icon) while the pointer stays still over it, no new `mouseenter`
  // fires so the fresh mount would start collapsed. The primary handoff is
  // the click-time flag set below; this mount check is a fallback for
  // remounts without a sidebar click (e.g. browser back/forward).
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (asideRef.current?.matches(":hover")) {
        setExpanded(true);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  // The sidebar and drawer own these layout states so opening them never
  // re-renders the page underneath (which caused the animation to drop frames).
  useLayoutEffect(() => {
    document.body.classList.toggle("sidebar-expanded", expanded);
    return () => document.body.classList.remove("sidebar-expanded");
  }, [expanded]);

  useLayoutEffect(() => {
    document.body.classList.toggle("notifications-open", notificationsOpen);
    return () => document.body.classList.remove("notifications-open");
  }, [notificationsOpen]);

  useEffect(() => {
    if (!notificationsOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        notificationsPanelRef.current?.contains(event.target as Node) ||
        notificationsButtonRef.current?.contains(event.target as Node) ||
        mobileNotificationsButtonRef.current?.contains(event.target as Node)
      ) {
        return;
      }
      setNotificationsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotificationsOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [notificationsOpen]);

  useEffect(() => {
    const breakpoint = window.matchMedia("(min-width: 768px)");
    const updateCollapsedWidth = () => {
      setCollapsedWidth(breakpoint.matches ? 80 : 64);
      setIsDesktop(breakpoint.matches);
    };

    breakpoint.addEventListener("change", updateCollapsedWidth);
    return () => breakpoint.removeEventListener("change", updateCollapsedWidth);
  }, []);

  const toggleNotifications = () => {
    const opening = !notificationsOpen;
    if (opening) {
      // Start the drawer at the expanded sidebar's edge so it is not hidden
      // behind the sidebar while that collapses.
      setPanelStartX(expanded ? 240 - collapsedWidth : 0);
      setExpanded(false);
    }
    setNotificationsOpen(opening);
  };

  const navItems = [
    {
      id: "home",
      label: "Home",
      icon: Home,
      onClick: () => {
        if (onTabChange) onTabChange("home");
        else navigate("/dashboard");
      },
    },
    {
      id: "create",
      label: "Post Item",
      icon: PlusCircle,
      onClick: () => {
        if (onOpenCreateModal) onOpenCreateModal();
        else navigate("/dashboard/create");
      },
    },
    {
      id: "claims",
      label: "Claims & Returned",
      icon: ClipboardList,
      onClick: () => {
        if (onTabChange) onTabChange("claims");
        else navigate("/dashboard/claims");
      },
    },
    {
      id: "notifications",
      label: "Notifications",
      icon: Bell,
      onClick: toggleNotifications,
    },
  ];

  const labelsVisible = expanded && !notificationsOpen;

  return (
    <>
    <motion.aside
      ref={asideRef}
      onMouseEnter={() => {
        if (!notificationsOpen) setExpanded(true);
      }}
      onMouseLeave={() => {
        const activeElement = document.activeElement;
        if (
          activeElement instanceof HTMLElement &&
          asideRef.current?.contains(activeElement) &&
          activeElement.matches(":focus-visible")
        ) {
          return;
        }
        if (
          activeElement instanceof HTMLElement &&
          asideRef.current?.contains(activeElement)
        ) {
          activeElement.blur();
        }
        setExpanded(false);
      }}
      onFocus={() => {
        if (!notificationsOpen) setExpanded(true);
      }}
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (
          (!(nextTarget instanceof Node) ||
            !event.currentTarget.contains(nextTarget)) &&
          !event.currentTarget.matches(":hover")
        ) {
          setExpanded(false);
        }
      }}
      initial={false}
      animate={{ width: expanded && !notificationsOpen ? 240 : collapsedWidth }}
      transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
      className={`shrink-0 bg-white dark:bg-neutral-900 hidden md:flex flex-col items-center py-5 fixed inset-y-0 left-0 z-50 selection:bg-[#E5192D] selection:text-white`}
    >
      {/* Top Logo */}
      <button
        onClick={() => navigate("/dashboard")}
        title="FoundIt Home"
        className="group absolute left-2.5 md:left-4.5 top-5 w-11 h-11 shrink-0 flex items-center justify-center rounded-2xl hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
      >
        <img
          src="/logo.jpeg"
          alt="FoundIt Logo"
          className="w-10 h-10 object-contain rounded-xl group-hover:scale-105 transition-transform"
        />
        <span className={`absolute left-full ml-2.5 top-1/2 -translate-y-1/2 whitespace-nowrap text-left font-sans text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100 transition-opacity duration-200 pointer-events-none ${labelsVisible ? "opacity-100" : "opacity-0"}`}>
          Found<span className="text-[#E5192D]">It</span>
        </span>
      </button>

      {/* Nav Items Stack */}
      <nav className="absolute left-2.5 md:left-4.5 top-[5.5rem] flex flex-col items-center space-y-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <div
              key={item.id}
              className="relative"
            >
              <Button
                variant="ghost"
                data-tour={`nav-${item.id}`}
                ref={
                  item.id === "notifications"
                    ? notificationsButtonRef
                    : undefined
                }
                onClick={() => {
                  if (
                    item.id === "home" ||
                    item.id === "claims" ||
                    item.id === "create"
                  ) {
                    // Capture hover synchronously: the click target is inside
                    // the aside, so a mouse click guarantees :hover here. The
                    // next page mount consumes this to stay expanded.
                    // Keyboard activation (no hover) correctly starts the next
                    // page collapsed.
                    rememberSchoolSidebarExpanded(
                      asideRef.current?.matches(":hover") ?? false,
                    );
                  }
                  item.onClick();
                }}
                title={item.label}
                aria-label={item.label}
                aria-expanded={
                  item.id === "notifications" ? notificationsOpen : undefined
                }
                className={`relative w-11 h-11 flex items-center justify-center rounded-xl cursor-pointer group border-0 p-0 ${
                  isActive || (item.id === "notifications" && notificationsOpen)
                    ? "text-[#E5192D] hover:text-[#E5192D] hover:bg-transparent dark:hover:bg-transparent"
                    : "text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100/80 dark:hover:bg-neutral-800"
                }`}
              >
                <span className="w-11 h-11 shrink-0 flex items-center justify-center">
                  <Icon
                    className={`size-5 transition-transform duration-200 group-hover:scale-110 ${
                      isActive ? "stroke-[2.3]" : "stroke-[1.8]"
                    }`}
                  />
                </span>

                {item.id === "notifications" && unreadCount > 0 && (
                  <Badge variant="notification" className="absolute top-1 right-1 min-w-4 h-4 rounded-md px-0.5 text-[9px] leading-none">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </Badge>
                )}

                <span className={`absolute left-full ml-3 whitespace-nowrap text-left text-sm font-semibold transition-opacity duration-200 ${labelsVisible ? "opacity-100" : "opacity-0"}`}>
                  {item.label}
                </span>
              </Button>

            </div>
          );
        })}
      </nav>

      <div className="absolute bottom-5 left-2.5 md:left-4.5">
        <SchoolAccountMenu
          labelsVisible={labelsVisible}
          active={activeTab === "profile"}
          onOpenMenu={() => setNotificationsOpen(false)}
        />
      </div>
    </motion.aside>
    {/* Mobile bottom navigation — replaces the sidebar below md */}
    {!hideMobileNav && (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-50 bg-white/95 dark:bg-neutral-900/95 dark:border-t dark:border-neutral-800 backdrop-blur-sm md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="grid grid-cols-5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeTab === item.id ||
            (item.id === "notifications" && notificationsOpen);
          return (
            <Button
              variant="ghost"
              key={item.id}
              data-tour={`mobile-nav-${item.id}`}
              ref={
                item.id === "notifications"
                  ? mobileNotificationsButtonRef
                  : undefined
              }
              onClick={() => {
                // On mobile the post form and notifications are full pages.
                if (
                  window.matchMedia("(max-width: 767px)").matches &&
                  (item.id === "create" || item.id === "notifications")
                ) {
                  navigate(
                    item.id === "create"
                      ? "/dashboard/create"
                      : "/dashboard/notifications",
                  );
                  return;
                }
                item.onClick();
              }}
              aria-label={item.label}
              aria-expanded={
                item.id === "notifications" ? notificationsOpen : undefined
              }
              className={`relative flex flex-col items-center gap-1 py-2.5 h-auto border-0 px-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E5192D] ${
                isActive
                  ? "text-[#E5192D] hover:text-[#E5192D] hover:bg-transparent dark:hover:bg-transparent"
                  : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
              }`}
            >
              <span className="relative flex h-6 items-center justify-center">
                <Icon
                  className={`w-5 h-5 ${
                    isActive ? "stroke-[2.3]" : "stroke-[1.8]"
                  }`}
                />
                {item.id === "notifications" && unreadCount > 0 && (
                  <Badge variant="notification" className="absolute -top-1.5 -right-2.5 min-w-5 h-5 rounded-md px-1 text-[10px] leading-none">
                    <span className="translate-y-[0.5px]">{unreadCount > 9 ? "9+" : unreadCount}</span>
                  </Badge>
                )}
              </span>
            </Button>
          );
        })}
        <button
          onClick={() => navigate("/dashboard/profile")}
          data-tour="mobile-nav-profile"
          aria-label="Profile"
          className={`relative flex flex-col items-center gap-1 py-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E5192D] ${
            activeTab === "profile"
              ? "text-[#E5192D]"
              : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
          }`}
        >
          <span className="flex h-6 items-center justify-center">
            <span className="flex h-5 w-5 items-center justify-center overflow-hidden rounded-full border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-800">
              {user?.avatar && !mobileAvatarFailed ? (
                <img
                  src={user.avatar}
                  alt=""
                  className="h-full w-full object-cover"
                  onError={() => setMobileAvatarFailed(true)}
                />
              ) : (
                <UserIcon className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" aria-hidden="true" />
              )}
            </span>
          </span>
        </button>
      </div>
    </nav>
    )}
    <AnimatePresence>
      {notificationsOpen && (
        <motion.aside
          ref={notificationsPanelRef}
          aria-label="Notifications"
          initial={{ opacity: 0, x: panelStartX }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          style={
            isDesktop
              ? { left: collapsedWidth, willChange: "transform, opacity" }
              : undefined
          }
          className="fixed z-40 flex flex-col bg-white dark:bg-neutral-900 dark:border-r dark:border-neutral-800 max-md:shadow-xl md:shadow-none max-md:inset-x-0 max-md:bottom-16 max-md:top-auto max-md:max-h-[70dvh] max-md:rounded-t-2xl max-md:dark:border-t max-md:dark:border-r-0 md:top-0 md:bottom-0 md:w-80"
        >
          <div className="flex shrink-0 items-center justify-between px-5 py-5">
            <div>
              <h2 className="font-bold text-base text-neutral-900 dark:text-neutral-100">
                Notifications
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setNotificationsOpen(false)}
              aria-label="Close notifications"
              className="w-8 h-8 flex items-center justify-center rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex shrink-0 items-center justify-between gap-3 px-5 py-2.5">
            <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
              {unreadCount} unread
            </p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  markAllNotificationsRead.mutate(undefined, {
                    onSuccess: () =>
                      toast.success("All notifications marked as read."),
                    onError: () =>
                      toast.error(
                        "Could not mark notifications as read. Please try again.",
                      ),
                  })
                }
                disabled={markAllNotificationsRead.isPending}
                className="text-xs font-semibold text-[#C81424] hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Mark all as read
              </button>
            )}
            {unreadCount === 0 && notifications.length > 0 && (
              <button
                type="button"
                disabled={deleteReadNotifications.isPending}
                onClick={() =>
                  deleteReadNotifications.mutate(undefined, {
                    onSuccess: () =>
                      toast.success("Read notifications cleared."),
                    onError: () =>
                      toast.error(
                        "Could not clear read notifications. Please try again.",
                      ),
                  })
                }
                className="text-xs font-semibold text-[#C81424] hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Clear all
              </button>
            )}
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
            {notifications.map((notification) => (
              <div
                key={notification.id}
                className={`flex w-full items-start gap-2 rounded-xl p-2 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 ${
                  notification.isRead ? "" : "bg-red-50/60 dark:bg-red-500/10"
                }`}
              >
                <button
                  type="button"
                  onClick={() => selectNotification(notification)}
                  className="min-w-0 flex-1 rounded-lg p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E5192D]"
                >
                  <span className="flex min-w-0 items-start justify-between gap-2">
                    <span className="min-w-0 break-words text-xs font-bold text-neutral-900 dark:text-neutral-100">
                      {notification.title}
                    </span>
                    <StatusBadge
                      status={notificationStatusLabel(notification.event)}
                    />
                  </span>
                  <p className="mt-1 whitespace-pre-line break-words text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                    {notification.message}
                  </p>
                  <span className="mt-1.5 block text-[10px] text-neutral-400 dark:text-neutral-500">
                    {formatNotificationTime(notification.createdAt)}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Clear notification: ${notification.title}`}
                  title="Clear notification"
                  onClick={() =>
                    deleteNotification.mutate(notification.id, {
                      onError: () =>
                        toast.error(
                          "Could not clear this notification. Please try again.",
                        ),
                    })
                  }
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-200 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
            {notifications.length === 0 && (
              <p className="px-5 py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                You’re all caught up.
              </p>
            )}
            <LoadMoreButton
              hasMore={Boolean(hasMoreNotifications)}
              isLoading={isFetchingMoreNotifications}
              onLoadMore={() => void fetchMoreNotifications()}
              compact
            />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
    </>
  );
};
