import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Menu, Moon, Sun, X } from "lucide-react";
import { useTheme } from "@/context/useTheme";
import { motion, AnimatePresence } from "motion/react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/context/useAuth";

const AuthModal = lazy(() =>
  import("@/components/auth/AuthModal").then((m) => ({ default: m.AuthModal })),
);

const ThemeToggleButton: React.FC<{
  theme: "light" | "dark";
  onToggle: () => void;
}> = ({ theme, onToggle }) => {
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className="p-2 rounded-full text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100/80 dark:hover:bg-neutral-800/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
    >
      {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
    </button>
  );
};

export const Navbar: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"signin" | "signup" | null>(
    null,
  );
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, isLoading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const autoOpenedRedirectRef = useRef<string | null>(null);

  const openAuthModal = (mode: "signin" | "signup") => {
    setMobileMenuOpen(false);
    setAuthModalMode(mode);
  };

  useEffect(() => {
    if (isLoading || isAuthenticated) return;
    if (location.pathname !== "/") return;
    const redirectParam = new URLSearchParams(location.search).get("redirect");
    if (!redirectParam) return;
    const key = `${location.pathname}${location.search}`;
    if (autoOpenedRedirectRef.current === key) return;
    autoOpenedRedirectRef.current = key;
    openAuthModal("signin");
  }, [isLoading, isAuthenticated, location.pathname, location.search]);

  useEffect(() => {
    const handleOpenAuth = (event: Event) => {
      const mode =
        event instanceof CustomEvent &&
        (event.detail === "signin" || event.detail === "signup")
          ? event.detail
          : "signin";
      openAuthModal(mode);
    };
    window.addEventListener("foundit:open-auth", handleOpenAuth);
    return () => window.removeEventListener("foundit:open-auth", handleOpenAuth);
  }, []);

  const isSchoolUser = user?.role === "school_user";

  const navLinks = [
    { name: "Home", path: "/", key: "home" },
    { name: "How It Works", path: "/#how-it-works", key: "how-it-works" },
    ...(isSchoolUser
      ? []
      : [{ name: "Browse Items", path: "/browse", key: "browse" }]),
  ];

  const isLanding = location.pathname === "/";
  const [scrolled, setScrolled] = useState(false);
  const [activeLandingSection, setActiveLandingSection] = useState<
    "home" | "how-it-works"
  >(location.hash === "#how-it-works" ? "how-it-works" : "home");
  const suppressScrollSpyRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);

  const suppressScrollSpyBriefly = () => {
    suppressScrollSpyRef.current = true;
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
    }
    suppressTimerRef.current = window.setTimeout(() => {
      suppressScrollSpyRef.current = false;
      suppressTimerRef.current = null;
    }, 900);
  };

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let rafId: number | null = null;
    if (isLanding && location.hash === "#how-it-works") {
      suppressScrollSpyBriefly();
      rafId = window.requestAnimationFrame(() => {
        setActiveLandingSection("how-it-works");
      });
    }
    let scrollRafId: number | null = null;
    const measureScroll = () => {
      scrollRafId = null;
      setScrolled(window.scrollY > 24);
      if (!isLanding || suppressScrollSpyRef.current) return;
      const howItWorksEl = document.getElementById("how-it-works");
      if (howItWorksEl && howItWorksEl.getBoundingClientRect().top <= 120) {
        setActiveLandingSection("how-it-works");
      } else {
        setActiveLandingSection("home");
      }
    };
    const handleScroll = () => {
      if (scrollRafId !== null) return;
      scrollRafId = window.requestAnimationFrame(measureScroll);
    };
    measureScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (scrollRafId !== null) window.cancelAnimationFrame(scrollRafId);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [isLanding, location.hash, location.pathname]);

  const getIsActive = (link: (typeof navLinks)[0]) => {
    if (link.key === "browse")
      return (
        location.pathname.startsWith("/browse") ||
        location.pathname === "/lost-items" ||
        location.pathname === "/found-items"
      );
    if (link.key === "how-it-works")
      return isLanding
        ? activeLandingSection === "how-it-works"
        : location.hash === "#how-it-works";
    if (link.key === "home")
      return isLanding && activeLandingSection === "home";
    return false;
  };

  const activeKey = navLinks.find((link) => getIsActive(link))?.key ?? null;
  const linkRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicatorStyle, setIndicatorStyle] = useState<{
    left: number;
    width: number;
  } | null>(null);

  useLayoutEffect(() => {
    const updateIndicator = () => {
      if (!activeKey) {
        setIndicatorStyle(null);
        return;
      }
      const activeEl = linkRefs.current[activeKey];
      if (!activeEl) {
        setIndicatorStyle(null);
        return;
      }
      setIndicatorStyle({
        left: activeEl.offsetLeft,
        width: activeEl.offsetWidth,
      });
    };

    updateIndicator();
    window.addEventListener("resize", updateIndicator);
    return () => window.removeEventListener("resize", updateIndicator);
  }, [activeKey, navLinks.length]);

  const handleNavClick = (link: (typeof navLinks)[0]) => {
    setMobileMenuOpen(false);

    if (link.key === "home") {
      suppressScrollSpyBriefly();
      setActiveLandingSection("home");
      navigate("/");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (link.key === "browse") {
      if (isSchoolUser) {
        navigate("/dashboard");
      } else {
        navigate("/browse?type=all");
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (link.key === "how-it-works") {
      suppressScrollSpyBriefly();
      setActiveLandingSection("how-it-works");
      if (location.pathname === "/") {
        const elem = document.getElementById("how-it-works");
        if (elem) elem.scrollIntoView({ behavior: "smooth" });
      } else {
        navigate("/#how-it-works");
        setTimeout(() => {
          const elem = document.getElementById("how-it-works");
          if (elem) elem.scrollIntoView({ behavior: "smooth" });
        }, 100);
      }
    }
  };

  return (
    <>
    <header
      className={`top-0 z-50 w-full transition-all ${
        isLanding ? "fixed" : "sticky"
      } ${
        mobileMenuOpen
          ? "bg-[#f7f7f8] dark:bg-neutral-950"
          : scrolled
            ? "border-b border-white/50 dark:border-neutral-800/80 bg-[#f7f7f8]/80 dark:bg-neutral-950/75 shadow-sm backdrop-blur-xl"
            : "border-b border-transparent bg-transparent"
      }`}
    >
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
        className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between"
      >
        <button
          onClick={() => {
            navigate("/");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="flex items-center gap-2.5 cursor-pointer text-left"
        >
          <img
            src="/logo.webp"
            alt="FoundIt logo"
            width={36}
            height={36}
            decoding="async"
            className="w-9 h-9 object-cover rounded-none shadow-none ring-0"
          />
          <span className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
            Found<span className="text-[#E5192D]">It</span>
          </span>
        </button>

        <nav
          className="relative hidden md:flex items-center gap-8 lg:absolute lg:left-1/2 lg:top-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2"
        >
          {navLinks.map((link) => {
            const isActive = link.key === activeKey;
            return (
              <button
                key={link.name}
                ref={(el) => {
                  linkRefs.current[link.key] = el;
                }}
                onClick={() => {
                  handleNavClick(link);
                }}
                className={`relative py-2 text-sm font-semibold transition-colors duration-200 cursor-pointer ${
                  isActive
                    ? "text-neutral-900 dark:text-white font-bold"
                    : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white"
                }`}
              >
                {link.name}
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

        <div className="hidden md:flex items-center gap-3">
          <ThemeToggleButton theme={theme} onToggle={toggleTheme} />
          {!isAuthenticated && (
            <>
              <button
                type="button"
                onClick={() => openAuthModal("signin")}
                className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 hover:text-neutral-900 dark:hover:text-white px-3 py-2 transition-colors cursor-pointer"
              >
                Sign in
              </button>

              <Button
                onClick={() => openAuthModal("signup")}
                className="h-11 px-6 rounded-full bg-[#E5192D] hover:bg-[#c81424] text-white font-semibold shadow-md shadow-red-500/20 transition-colors duration-300 cursor-pointer"
              >
                Sign up
              </Button>
            </>
          )}
        </div>

        <div className="flex md:hidden items-center gap-2">
          <ThemeToggleButton theme={theme} onToggle={toggleTheme} />
          {!isAuthenticated && (
            <Button
              size="sm"
              onClick={() => openAuthModal("signup")}
              className="h-9 px-3.5 rounded-full bg-[#E5192D] text-white text-xs font-semibold cursor-pointer"
            >
              Sign up
            </Button>
          )}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? (
              <X className="w-6 h-6" />
            ) : (
              <Menu className="w-6 h-6" />
            )}
          </button>
        </div>
      </motion.div>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="md:hidden border-b border-neutral-200 dark:border-neutral-800 bg-[#f7f7f8] dark:bg-neutral-950 px-4 pt-2 pb-6 shadow-xl"
          >
            <div className="flex flex-col space-y-3">
              {navLinks.map((link) => {
                const isActive = getIsActive(link);
                return (
                  <button
                    key={link.name}
                    onClick={() => handleNavClick(link)}
                    className={`text-left px-3 py-2 rounded-md text-base font-medium transition-colors ${
                      isActive
                        ? "bg-red-50 dark:bg-red-950/50 text-[#E5192D] font-bold"
                        : "text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                    }`}
                  >
                    {link.name}
                  </button>
                );
              })}

              {!isAuthenticated && (
                <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex flex-col gap-2">
                  <button
                    onClick={() => openAuthModal("signin")}
                    className="text-left py-2 text-sm font-semibold text-neutral-700 dark:text-neutral-200 hover:text-neutral-900 dark:hover:text-white"
                  >
                    Sign in
                  </button>
                  <button
                    onClick={() => openAuthModal("signup")}
                    className="text-left py-2 text-sm font-semibold text-[#E5192D]"
                  >
                    Create an account (Sign up)
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
    {authModalMode && (
      <Suspense fallback={null}>
        <AuthModal
          key={authModalMode}
          initialMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
        />
      </Suspense>
    )}
    </>
  );
};
