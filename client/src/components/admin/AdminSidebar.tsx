import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftRight,
  Bell,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LoadMoreButton } from "@/components/LoadMoreButton";
import { SwitchViewConfirmModal } from "@/components/SwitchViewConfirmModal";
import { useAuth } from "@/context/useAuth";
import { useTheme } from "@/context/useTheme";
import type { NotificationKind } from "@/services/notificationService";
import { StatusBadge } from "./StatusBadge";
import {
  getAdminSidebarExpanded,
  rememberAdminSidebarExpanded,
} from "./sidebarStickyState";

export interface AdminNotification {
  id: string;
  title: string;
  description: string;
  time: string;
  requestId: string | null;
  kind: NotificationKind;
  status: string;
  read: boolean;
}

export interface AdminSidebarItem<TSection extends string = string> {
  id: TSection;
  label: string;
  compactLabel: string;
  icon: LucideIcon;
  group?: string;
}

interface AdminSidebarProps<TSection extends string> {
  activeSection: TSection;
  navigation: AdminSidebarItem<TSection>[];
  notifications: AdminNotification[];
  unreadCount?: number;
  hasMoreNotifications?: boolean;
  isFetchingMoreNotifications?: boolean;
  onLoadMoreNotifications?: () => void;
  onSectionChange: (section: TSection) => void;
  onNotificationSelect: (notification: AdminNotification) => void;
  onClearNotification: (notificationId: string) => void;
  onClearAllRead: () => void;
  onMarkAllRead: () => void;
  isMarkingAllRead?: boolean;
  isClearingAllRead?: boolean;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

interface AdminAccountMenuProps {
  labelsVisible: boolean;
}

function AdminAccountMenu({ labelsVisible }: AdminAccountMenuProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirmSwitchOpen, setConfirmSwitchOpen] = useState(false);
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

  const name =
    user?.name || (user?.role === "admin" ? "Admin" : "Staff");
  const email = user?.email || "osa@wmsu.edu.ph";

  const handleSignOut = async () => {
    setOpen(false);
    await logout();
    navigate("/");
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label="Open account menu"
        aria-expanded={open}
        aria-controls="admin-account-menu"
        title={labelsVisible ? undefined : name}
        className="group relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-neutral-700 transition-colors hover:bg-neutral-100/80 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-800">
          <img
            src={user?.avatar || "/images/avatars/vaughn_evangelista.svg"}
            alt=""
            className="h-full w-full object-cover"
            onError={(event) => {
              event.currentTarget.src =
                "/images/avatars/vaughn_evangelista.svg";
            }}
          />
        </span>
        <span
          aria-hidden="true"
          className={`absolute left-full ml-3 whitespace-nowrap text-left text-sm font-semibold transition-opacity duration-200 ${
            labelsVisible ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          {name}
        </span>
      </button>

      {open && (
        <div
          id="admin-account-menu"
          role="menu"
          aria-label="Account"
          className="absolute bottom-full left-0 z-50 mb-2 w-56 rounded-2xl border border-neutral-100 bg-white p-2 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div className="mb-1 border-b border-neutral-100 px-3 py-2 dark:border-neutral-800">
            <p className="truncate text-xs font-bold text-neutral-900 dark:text-neutral-100">
              {name}
            </p>
            <p className="truncate text-[11px] text-neutral-400 dark:text-neutral-500">
              {email}
            </p>
          </div>
          {user?.role === "staff" && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setConfirmSwitchOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              <ArrowLeftRight
                className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400"
                aria-hidden="true"
              />
              Switch to School User
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={theme === "dark"}
            aria-label="Dark mode"
            onClick={toggleTheme}
            className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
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
            onClick={handleSignOut}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-bold text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-red-400 dark:hover:bg-red-500/10"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
      <SwitchViewConfirmModal
        open={confirmSwitchOpen}
        targetLabel="School User"
        onCancel={() => setConfirmSwitchOpen(false)}
        onConfirm={() => {
          setConfirmSwitchOpen(false);
          navigate("/dashboard");
        }}
      />
    </div>
  );
}

export function AdminSidebar<TSection extends string>({
  activeSection,
  navigation,
  notifications,
  unreadCount: unreadCountProp,
  hasMoreNotifications = false,
  isFetchingMoreNotifications = false,
  onLoadMoreNotifications,
  onSectionChange,
  onNotificationSelect,
  onClearNotification,
  onClearAllRead,
  onMarkAllRead,
  isMarkingAllRead = false,
  isClearingAllRead = false,
  mobileOpen = false,
  onMobileClose = () => {},
}: AdminSidebarProps<TSection>) {
  const { user } = useAuth();
  const accountName =
    user?.name || (user?.role === "admin" ? "Admin" : "Staff");
  const asideRef = useRef<HTMLElement>(null);
  const notificationsPanelRef = useRef<HTMLElement>(null);
  const notificationsButtonRef = useRef<HTMLButtonElement>(null);
  const [panelStartX, setPanelStartX] = useState(0);
  const [expanded, setExpanded] = useState<boolean>(() =>
    getAdminSidebarExpanded(),
  );
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [collapsedWidth, setCollapsedWidth] = useState(() =>
    window.matchMedia("(min-width: 768px)").matches ? 80 : 64,
  );
  const [isDesktop, setIsDesktop] = useState(() =>
    window.matchMedia("(min-width: 768px)").matches,
  );
  const unreadCount =
    unreadCountProp ?? notifications.filter(({ read }) => !read).length;

  const setPanelOpen = useCallback((open: boolean) => {
    if (open) {
      // Start the drawer at the expanded sidebar's edge so it is not hidden
      // behind the sidebar while that collapses.
      setPanelStartX(expanded ? 240 - collapsedWidth : 0);
      setExpanded(false);
      rememberAdminSidebarExpanded(false);
    }
    setNotificationsOpen(open);
  }, [collapsedWidth, expanded]);

  const toggleExpanded = useCallback(() => {
    setExpanded((current) => {
      const next = !current;
      rememberAdminSidebarExpanded(next);
      if (next) {
        setNotificationsOpen(false);
      }
      return next;
    });
  }, []);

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
        notificationsButtonRef.current?.contains(event.target as Node)
      ) {
        return;
      }
      setPanelOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanelOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [notificationsOpen, setPanelOpen]);

  useEffect(() => {
    const breakpoint = window.matchMedia("(min-width: 768px)");
    const updateCollapsedWidth = () => {
      setCollapsedWidth(breakpoint.matches ? 80 : 64);
      setIsDesktop(breakpoint.matches);
    };

    breakpoint.addEventListener("change", updateCollapsedWidth);
    return () => breakpoint.removeEventListener("change", updateCollapsedWidth);
  }, []);

  // Mobile drawer: lock page scroll and close on Escape while it is open.
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onMobileClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen, onMobileClose]);

  const labelsVisible = expanded && !notificationsOpen;
  const navGroups: Array<{
    label?: string;
    items: AdminSidebarItem<TSection>[];
  }> = [];
  for (const item of navigation) {
    const last = navGroups[navGroups.length - 1];
    if (last && last.label === item.group) {
      last.items.push(item);
    } else {
      navGroups.push({ label: item.group, items: [item] });
    }
  }

  return (
    <>
      <motion.aside
        ref={asideRef}
        initial={false}
        animate={{
          width: expanded && !notificationsOpen ? 240 : collapsedWidth,
        }}
        transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
        className="fixed inset-y-0 left-0 z-50 hidden shrink-0 flex-col items-center bg-white dark:bg-neutral-900 py-5 selection:bg-[#E5192D] selection:text-white md:flex"
      >
        {labelsVisible ? (
          <>
            <Link
              to="/admin"
              aria-label="FoundIt dashboard"
              className="group absolute left-2.5 top-5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl hover:bg-neutral-50 dark:hover:bg-neutral-800 md:left-4.5"
            >
              <img
                src="/logo.jpeg"
                alt=""
                width={40}
                height={40}
                className="h-10 w-10 rounded-xl object-contain transition-transform group-hover:scale-105"
              />
              <span
                aria-hidden="true"
                className="absolute left-full top-1/2 ml-2.5 -translate-y-1/2 whitespace-nowrap text-left font-sans text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100"
              >
                Found<span className="text-[#E5192D]">It</span>
              </span>
            </Link>
            <button
              type="button"
              onClick={toggleExpanded}
              aria-label="Collapse sidebar"
              aria-expanded={true}
              title="Collapse sidebar"
              className="absolute right-3.5 top-6 flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={toggleExpanded}
            aria-label="Expand sidebar"
            aria-expanded={false}
            title="Expand sidebar"
            className="group absolute left-2.5 top-5 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 md:left-4.5"
          >
            <img
              src="/logo.jpeg"
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl object-contain transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0"
            />
            <PanelLeftOpen
              className="absolute h-5 w-5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
              aria-hidden="true"
            />
          </button>
        )}

        <nav
          aria-label="OSA workspace"
          className="absolute left-2.5 top-[5rem] flex flex-col items-start md:left-4.5"
        >
          {navGroups.map((section, groupIndex) => (
            <div
              key={section.label ?? `group-${groupIndex}`}
              className={groupIndex > 0 ? "mt-5 flex flex-col gap-1" : "flex flex-col gap-1"}
            >
              {section.label && (
                <div className="relative mb-1 flex h-5 w-11 items-center justify-center">
                  <span
                    aria-hidden="true"
                    className={`h-px w-5 bg-neutral-200 transition-opacity duration-200 dark:bg-neutral-800 ${
                      labelsVisible ? "opacity-0" : "opacity-100"
                    }`}
                  />
                  <span
                    className={`pointer-events-none absolute left-3 whitespace-nowrap text-xs font-normal text-neutral-500 transition-opacity duration-200 dark:text-neutral-400 ${
                      labelsVisible ? "opacity-100" : "opacity-0"
                    }`}
                  >
                    {section.label}
                  </span>
                </div>
              )}
              {section.items.map(({ id, label, compactLabel, icon: Icon }) => {
                const active = activeSection === id;
                return (
                  <button
                    key={id}
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      rememberAdminSidebarExpanded(expanded);
                      onSectionChange(id);
                    }}
                    className={`group relative flex h-9 w-11 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] ${
                      active
                        ? "bg-neutral-100 text-[#E5192D] dark:bg-neutral-800"
                        : "text-neutral-600 hover:bg-neutral-100/80 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                    }`}
                  >
                    <Icon
                      className="h-[18px] w-[18px] shrink-0"
                      strokeWidth={active ? 2 : 1.5}
                      aria-hidden="true"
                    />
                    <span className="sr-only">{compactLabel}</span>
                    <span
                      aria-hidden="true"
                      className={`absolute left-full ml-3 whitespace-nowrap text-left text-sm font-medium transition-opacity duration-200 ${
                        labelsVisible
                          ? "opacity-100"
                          : "pointer-events-none opacity-0"
                      }`}
                    >
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div
          className={`absolute bottom-5 left-2.5 flex flex-col items-start gap-1 border-t pt-3 transition-colors duration-200 md:left-4.5 ${
            labelsVisible
              ? "border-transparent"
              : "border-neutral-100 dark:border-neutral-800"
          }`}
        >
          <button
            ref={notificationsButtonRef}
            type="button"
            title="Notifications"
            aria-label={`Notifications, ${unreadCount} unread`}
            aria-expanded={notificationsOpen}
            aria-controls="admin-notification-panel"
            onClick={() => setPanelOpen(!notificationsOpen)}
            className={`group relative flex h-9 w-11 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] ${
              notificationsOpen
                ? "bg-neutral-100 text-[#E5192D] dark:bg-neutral-800"
                : "text-neutral-600 hover:bg-neutral-100/80 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            }`}
          >
            <Bell
              className="h-[18px] w-[18px] shrink-0"
              strokeWidth={notificationsOpen ? 2 : 1.5}
              aria-hidden="true"
            />
            <span className="sr-only">Notifications</span>
            {unreadCount > 0 && !labelsVisible && (
              <Badge
                variant="notification"
                aria-hidden="true"
                className="absolute top-0.5 right-1 h-4 min-w-4 rounded-md px-0.5 text-[9px] leading-none"
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </Badge>
            )}
            <span
              aria-hidden="true"
              className={`absolute left-full ml-3 inline-flex items-center gap-2 whitespace-nowrap text-left text-sm font-medium transition-opacity duration-200 ${
                labelsVisible ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <span>Notifications</span>
              {unreadCount > 0 && (
                <span className="font-mono text-xs font-normal text-neutral-500 tabular-nums dark:text-neutral-400">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </span>
          </button>
          <AdminAccountMenu labelsVisible={labelsVisible} />
        </div>
      </motion.aside>

      {/* Mobile navigation drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              key="admin-nav-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={onMobileClose}
              aria-hidden="true"
              className="fixed inset-0 z-40 bg-neutral-950/50 backdrop-blur-[1px] md:hidden"
            />
            <motion.aside
              key="admin-mobile-nav"
              id="admin-mobile-nav"
              role="dialog"
              aria-modal="true"
              aria-label="OSA navigation"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
              className="fixed inset-y-0 left-0 z-50 flex w-[min(18rem,85vw)] flex-col bg-white shadow-2xl dark:bg-neutral-900 md:hidden"
            >
              <div className="flex items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3 dark:border-neutral-800">
                <Link
                  to="/admin"
                  onClick={onMobileClose}
                  aria-label="FoundIt dashboard"
                  className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
                >
                  <img
                    src="/logo.jpeg"
                    alt=""
                    width={36}
                    height={36}
                    className="h-9 w-9 shrink-0 rounded-xl object-contain"
                  />
                  <span className="truncate font-sans text-xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                    Found<span className="text-[#E5192D]">It</span>
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={onMobileClose}
                  aria-label="Close navigation menu"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <nav
                aria-label="OSA workspace"
                className="min-h-0 flex-1 overflow-y-auto px-3 py-4"
              >
                {navGroups.map((section, groupIndex) => (
                  <div
                    key={section.label ?? `mobile-group-${groupIndex}`}
                    className={groupIndex > 0 ? "mt-5" : undefined}
                  >
                    {section.label && (
                      <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                        {section.label}
                      </p>
                    )}
                    <div className="flex flex-col gap-0.5">
                      {section.items.map(({ id, label, icon: Icon }) => {
                        const active = activeSection === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-current={active ? "page" : undefined}
                            onClick={() => {
                              rememberAdminSidebarExpanded(false);
                              onSectionChange(id);
                              onMobileClose();
                            }}
                            className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] ${
                              active
                                ? "bg-neutral-100 text-[#E5192D] dark:bg-neutral-800"
                                : "text-neutral-600 hover:bg-neutral-100/80 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                            }`}
                          >
                            <Icon
                              className="h-[18px] w-[18px] shrink-0"
                              strokeWidth={active ? 2 : 1.5}
                              aria-hidden="true"
                            />
                            <span className="truncate">{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </nav>

              <div className="border-t border-neutral-100 px-3 py-3 dark:border-neutral-800">
                <button
                  type="button"
                  title="Notifications"
                  aria-label={`Notifications, ${unreadCount} unread`}
                  aria-expanded={notificationsOpen}
                  aria-controls="admin-notification-panel"
                  onClick={() => {
                    onMobileClose();
                    setPanelOpen(!notificationsOpen);
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] ${
                    notificationsOpen
                      ? "bg-neutral-100 text-[#E5192D] dark:bg-neutral-800"
                      : "text-neutral-600 hover:bg-neutral-100/80 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  }`}
                >
                  <span className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center">
                    <Bell
                      className="h-[18px] w-[18px]"
                      strokeWidth={notificationsOpen ? 2 : 1.5}
                      aria-hidden="true"
                    />
                    {unreadCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1.5 -top-1.5 h-2 w-2 rounded-full bg-[#E5192D]"
                      />
                    )}
                  </span>
                  <span className="flex-1 text-left">Notifications</span>
                  {unreadCount > 0 && (
                    <span className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
                <div className="mt-1 flex items-center gap-1 px-1">
                  <AdminAccountMenu labelsVisible={false} />
                  <span className="min-w-0 truncate text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    {accountName}
                  </span>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {notificationsOpen && (
        <div
          aria-hidden="true"
          onClick={() => setPanelOpen(false)}
          className="fixed inset-0 z-30 bg-neutral-950/50 md:hidden"
        />
      )}

      <AnimatePresence>
        {notificationsOpen && (
          <motion.aside
            ref={notificationsPanelRef}
            id="admin-notification-panel"
            aria-label="Notifications"
            initial={{ opacity: 0, x: panelStartX }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            style={{
              left: isDesktop ? collapsedWidth : 0,
              willChange: "transform, opacity",
            }}
            className="fixed bottom-0 top-0 z-40 flex w-[min(20rem,calc(100vw-2rem))] flex-col bg-white dark:bg-neutral-900 dark:border-r dark:border-neutral-800 max-md:shadow-xl md:shadow-none"
          >
            <div className="flex items-center justify-between px-5 py-5">
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  Notifications
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="Close notifications"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-3 px-5 py-2.5">
              <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                {unreadCount} unread
              </p>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={isMarkingAllRead}
                  onClick={onMarkAllRead}
                  className="text-xs font-semibold text-[#C81424] hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Mark all as read
                </button>
              )}
              {unreadCount === 0 && notifications.length > 0 && (
                <button
                  type="button"
                  disabled={isClearingAllRead}
                  onClick={onClearAllRead}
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
                    notification.read ? "" : "bg-red-50/60 dark:bg-red-500/10"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onNotificationSelect(notification);
                      setPanelOpen(false);
                    }}
                    className="min-w-0 flex-1 rounded-lg p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E5192D]"
                  >
                    <span className="flex min-w-0 items-start justify-between gap-2">
                      <span className="min-w-0 break-words text-xs font-bold text-neutral-900 dark:text-neutral-100">
                        {notification.title}
                      </span>
                      <StatusBadge status={notification.status} />
                    </span>
                    <span className="mt-1 block whitespace-pre-line break-words text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                      {notification.description}
                    </span>
                    <span className="mt-1.5 block text-[10px] text-neutral-400 dark:text-neutral-500">
                      {notification.time}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Clear notification: ${notification.title}`}
                    title="Clear notification"
                    onClick={() => onClearNotification(notification.id)}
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
              {onLoadMoreNotifications && (
                <LoadMoreButton
                  hasMore={hasMoreNotifications}
                  isLoading={isFetchingMoreNotifications}
                  onLoadMore={onLoadMoreNotifications}
                  compact
                />
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
