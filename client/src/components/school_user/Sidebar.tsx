import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FC,
} from "react";
import {
  ArrowLeftRight,
  Bell,
  ClipboardList,
  Compass,
  Home,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Sun,
  User as UserIcon,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import toast from "react-hot-toast";
import { Badge } from "@/components/ui/badge";
import { SwitchViewConfirmModal } from "@/components/SwitchViewConfirmModal";
import { useAuth } from "@/context/useAuth";
import { useTheme } from "@/context/useTheme";
import { StatusBadge } from "@/components/admin/StatusBadge";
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

// Remember where the sliding underline sat so the animation still plays when
// the dashboard nav remounts between routes.
let lastNavIndicator: { left: number; width: number } | null = null;

interface SidebarProps {
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  onOpenCreateModal?: () => void;
  hideMobileNav?: boolean;
}

function SchoolAccountMenu({ onSelect }: { onSelect?: () => void }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirmSwitchOpen, setConfirmSwitchOpen] = useState(false);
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
    <div className="relative" ref={menuRef} data-tour="mobile-nav-profile">
      <button
        type="button"
        data-tour="school-profile-menu"
        onClick={() => setOpen((current) => !current)}
        aria-label="Open profile menu"
        aria-expanded={open}
        aria-controls="account-profile-dropdown"
        className="group flex h-10 w-10 items-center justify-center rounded-full text-neutral-700 transition-colors hover:bg-neutral-100/80 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-800">
          {customAvatar ? (
            <img
              src={customAvatar}
              alt=""
              className="h-full w-full object-cover"
              onError={() => setAvatarFailed(true)}
            />
          ) : (
            <UserIcon
              className="h-4 w-4 text-neutral-500 dark:text-neutral-400"
              aria-hidden="true"
            />
          )}
        </span>
      </button>

      {open && (
        <div
          id="account-profile-dropdown"
          role="menu"
          aria-label="Account"
          className="absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl border border-neutral-100 bg-white p-2 shadow-xl animate-in fade-in zoom-in-95 duration-150 dark:border-neutral-800 dark:bg-neutral-900"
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
              onSelect?.();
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
              onSelect?.();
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
                onSelect?.();
                setConfirmSwitchOpen(true);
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
                <Sun
                  className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400"
                  aria-hidden="true"
                />
              ) : (
                <Moon
                  className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400"
                  aria-hidden="true"
                />
              )}
              Dark mode
            </span>
            <span
              aria-hidden="true"
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${
                theme === "dark"
                  ? "bg-[#E5192D]"
                  : "bg-neutral-200 dark:bg-neutral-700"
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
              onSelect?.();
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
      <SwitchViewConfirmModal
        open={confirmSwitchOpen}
        targetLabel={user?.role === "admin" ? "Admin" : "Staff"}
        onCancel={() => setConfirmSwitchOpen(false)}
        onConfirm={() => {
          setConfirmSwitchOpen(false);
          navigate("/admin");
        }}
      />
    </div>
  );
}

export const Sidebar: FC<SidebarProps> = ({
  activeTab = "home",
  onTabChange,
  onOpenCreateModal,
  hideMobileNav = false,
}) => {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsPanelRef = useRef<HTMLElement>(null);
  const notificationsButtonRef = useRef<HTMLButtonElement>(null);
  const { unreadCount: summaryUnreadCount } = useNotificationSummary();
  const {
    notifications,
    unreadCount: listUnreadCount,
    isLoading: isLoadingNotifications,
  } = useInfiniteNotifications(100, { enabled: notificationsOpen });
  const unreadCount =
    notificationsOpen && !isLoadingNotifications
      ? listUnreadCount
      : summaryUnreadCount;
  const deleteReadNotifications = useDeleteReadNotifications();
  const deleteNotification = useDeleteNotification();
  const markAllNotificationsRead = useMarkAllNotificationsRead();
  const markNotificationRead = useMarkNotificationRead();

  useEffect(() => {
    if (!notificationsOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotificationsOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [notificationsOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 4);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const selectNotification = (notification: (typeof notifications)[number]) => {
    if (!notification.isRead) {
      markNotificationRead.mutate(notification.id, {
        onError: () =>
          toast.error("Could not update this notification. Please try again."),
      });
    }
    setNotificationsOpen(false);
    if (notification.kind === "account") {
      navigate("/dashboard/profile");
      return;
    }
    const isLostItemOwnerReturnNotice =
      notification.kind === "return" &&
      (notification.title === "Someone returned your lost item" ||
        notification.title === "Approved return cancelled" ||
        notification.title === "Lost item returned");
    if (isLostItemOwnerReturnNotice && notification.itemId) {
      navigate(`/dashboard/items/${notification.itemId}`);
      return;
    }
    const isClaimOrReturnOutcome =
      (notification.kind === "claim" || notification.kind === "return") &&
      notification.event !== "submitted" &&
      notification.event !== "received";
    if (isClaimOrReturnOutcome) {
      const statusTab =
        notification.event === "claimed" ||
        notification.title === "Item claimed"
          ? "Claimed"
          : notification.event === "approved"
            ? "Approved"
            : notification.event === "rejected"
              ? "Rejected"
              : notification.event === "returned"
                ? "Returned"
                : "Pending";
      navigate(`/dashboard/claims?status=${encodeURIComponent(statusTab)}`);
      return;
    }
    if (notification.itemId) {
      navigate(`/dashboard/items/${notification.itemId}`);
      return;
    }
    if (notification.kind === "claim" || notification.kind === "return") {
      navigate("/dashboard/claims");
    }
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
  ];

  const handleNav = (action: () => void) => {
    setMenuOpen(false);
    setNotificationsOpen(false);
    action();
  };

  const activeKey = navItems.some((item) => item.id === activeTab)
    ? activeTab
    : null;
  const navRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicatorStyle, setIndicatorStyle] = useState<{
    left: number;
    width: number;
  } | null>(() => lastNavIndicator);

  useLayoutEffect(() => {
    const updateIndicator = () => {
      if (!activeKey) {
        lastNavIndicator = null;
        setIndicatorStyle(null);
        return;
      }
      const activeEl = navRefs.current[activeKey];
      if (!activeEl) {
        setIndicatorStyle(null);
        return;
      }
      const nextStyle = {
        left: activeEl.offsetLeft,
        width: activeEl.offsetWidth,
      };
      lastNavIndicator = nextStyle;
      setIndicatorStyle(nextStyle);
    };

    updateIndicator();
    window.addEventListener("resize", updateIndicator);
    return () => window.removeEventListener("resize", updateIndicator);
  }, [activeKey]);

  return (
    <>
      <header
        className={`sticky top-0 z-40 w-full border-b bg-[#f7f7f8] transition-[border-color,box-shadow] duration-300 dark:bg-neutral-950 ${
          scrolled
            ? "border-neutral-200/80 shadow-sm dark:border-neutral-800/80"
            : "border-transparent shadow-none"
        }`}
      >
        <div className="relative mx-auto flex h-20 w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            aria-label="FoundIt dashboard"
            className="flex shrink-0 cursor-pointer items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
          >
            <img
              src="/logo.webp"
              alt=""
              width={36}
              height={36}
              className="h-9 w-9 object-cover"
            />
            <span className="font-sans text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
              Found<span className="text-[#E5192D]">It</span>
            </span>
          </button>

          <nav
            aria-label="School workspace"
            className="relative hidden min-w-0 items-center gap-8 md:flex lg:absolute lg:left-1/2 lg:top-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  ref={(el) => {
                    navRefs.current[item.id] = el;
                  }}
                  data-tour={`nav-${item.id}`}
                  onClick={() => handleNav(item.onClick)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative cursor-pointer rounded-sm py-2 text-sm font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] ${
                    isActive
                      ? "font-bold text-neutral-900 dark:text-white"
                      : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
                  }`}
                >
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
            {indicatorStyle && (
              <motion.span
                aria-hidden="true"
                initial={false}
                animate={{
                  x: indicatorStyle.left,
                  width: indicatorStyle.width,
                }}
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
                className="pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-[#E5192D]"
              />
            )}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button
              ref={notificationsButtonRef}
              type="button"
              data-tour="nav-notifications"
              title="Notifications"
              aria-label={`Notifications, ${unreadCount} unread`}
              aria-expanded={notificationsOpen}
              aria-controls="school-notification-panel"
              onClick={() => {
                setMenuOpen(false);
                setNotificationsOpen((current) => !current);
              }}
              className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] ${
                notificationsOpen || activeTab === "notifications"
                  ? "bg-red-50 text-[#E5192D] dark:bg-red-500/10 dark:text-red-400"
                  : "text-neutral-600 hover:bg-neutral-100/80 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              }`}
            >
              <Bell className="h-5 w-5" aria-hidden="true" />
              {unreadCount > 0 && (
                <Badge
                  variant="notification"
                  aria-hidden="true"
                  className="absolute right-0.5 top-0.5 h-4 min-w-4 rounded-md px-0.5 text-[9px] leading-none"
                >
                  {unreadCount > 9 ? "9+" : unreadCount}
                </Badge>
              )}
            </button>

            <SchoolAccountMenu
              onSelect={() => {
                setMenuOpen(false);
                setNotificationsOpen(false);
              }}
            />

            {!hideMobileNav && (
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen(false);
                  setMenuOpen((current) => !current);
                }}
                aria-label={
                  menuOpen ? "Close navigation menu" : "Open navigation menu"
                }
                aria-expanded={menuOpen}
                aria-controls="school-mobile-menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-700 transition-colors hover:bg-neutral-100/80 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 md:hidden"
              >
                {menuOpen ? (
                  <X className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Menu className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>

        {menuOpen && !hideMobileNav && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 top-20 z-30 bg-neutral-950/40 animate-in fade-in duration-150 md:hidden"
            />
            <nav
              id="school-mobile-menu"
              aria-label="School workspace"
              className="absolute inset-x-0 top-full z-40 border-b border-neutral-200 bg-white px-3 py-3 shadow-xl animate-in fade-in slide-in-from-top-2 duration-200 dark:border-neutral-800 dark:bg-neutral-900 md:hidden"
            >
                <div className="flex flex-col gap-0.5">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-tour={`mobile-nav-${item.id}`}
                        onClick={() => handleNav(item.onClick)}
                        aria-current={isActive ? "page" : undefined}
                        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] ${
                          isActive
                            ? "bg-red-50 text-[#E5192D] dark:bg-red-500/10 dark:text-red-400"
                            : "text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                        }`}
                      >
                        <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                        {item.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      handleNav(() => {
                        setNotificationsOpen(true);
                      })
                    }
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  >
                    <Bell className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    <span className="flex-1">Notifications</span>
                    {unreadCount > 0 && (
                      <span className="rounded-full bg-[#E5192D] px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-white tabular-nums">
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    )}
                  </button>
                </div>

                <div className="my-2 border-t border-neutral-100 dark:border-neutral-800" />

                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleNav(() => navigate("/dashboard/profile"))}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  >
                    <UserIcon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    Profile
                  </button>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  >
                    {theme === "dark" ? (
                      <Sun className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    ) : (
                      <Moon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    )}
                    Dark mode
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuOpen(false);
                      await logout();
                      navigate("/");
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-red-400 dark:hover:bg-red-500/10"
                  >
                    <LogOut className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    Sign out
                  </button>
                </div>
            </nav>
          </>
        )}
      </header>

      {notificationsOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setNotificationsOpen(false)}
            className="fixed inset-0 z-40 bg-neutral-950/40 animate-in fade-in duration-150"
          />
          <aside
            ref={notificationsPanelRef}
            id="school-notification-panel"
            aria-label="Notifications"
            className="fixed left-2 right-2 top-[5.5rem] z-50 flex max-h-[70dvh] flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl animate-in fade-in slide-in-from-top-2 duration-200 dark:border-neutral-800 dark:bg-neutral-900 md:left-auto md:right-4 md:top-20 md:mt-2 md:w-80"
          >
              <div className="flex shrink-0 items-center justify-between px-5 py-4">
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  Notifications
                </h2>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  aria-label="Close notifications"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-2">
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
                      <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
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
                {isLoadingNotifications && notifications.length === 0 ? (
                  <p className="px-5 py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    Loading notifications…
                  </p>
                ) : notifications.length === 0 ? (
                  <p className="px-5 py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    You’re all caught up.
                  </p>
                ) : null}
              </div>
          </aside>
        </>
      )}
    </>
  );
};
