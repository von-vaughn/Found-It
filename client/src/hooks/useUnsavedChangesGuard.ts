import { useCallback, useEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";

/**
 * Blocks in-app route navigation and browser tab close/refresh while `when` is
 * true. Call `allowNextNavigation()` immediately before programmatic redirects
 * (such as after a successful form submission) to bypass the prompt.
 */
export function useUnsavedChangesGuard(when: boolean) {
  const allowNavigationRef = useRef(false);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !allowNavigationRef.current &&
      when &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );

  useEffect(() => {
    if (!when) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowNavigationRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [when]);

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        blocker.reset();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [blocker]);

  const allowNextNavigation = useCallback(() => {
    allowNavigationRef.current = true;
  }, []);

  return { blocker, allowNextNavigation };
}
