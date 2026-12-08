import React from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/context/useAuth";
import { LoadingScreen } from "@/components/LoadingScreen";
import { paths } from "@/routes/paths";
import { resolveSafeRedirect } from "./schoolUserGuard";

// The landing page is for guests; signed-in users go straight to their dashboard.
export const RedirectIfAuthenticated: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const { user, isLoading } = useAuth();
  const [searchParams] = useSearchParams();

  if (isLoading) {
    return <LoadingScreen message="Checking credentials…" />;
  }

  if (user) {
    const roleHome =
      user.role === "staff" || user.role === "admin"
        ? paths.admin
        : paths.dashboard;
    const target = resolveSafeRedirect(
      searchParams.get("redirect"),
      user.role,
      roleHome,
    );
    return <Navigate to={target} replace />;
  }

  return <>{children}</>;
};
