import React, { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { AuthContext, type Role } from "@/context/auth-context";
import { authService } from "@/services/authService";
import {
  authChannel,
  extractApiErrorMessage,
  getAccessToken,
  getInMemoryUser,
  hasSessionHint,
  refreshAccessToken,
  setAccessToken,
  setInMemoryUser,
  setSessionHint,
  type AuthSyncEvent,
  type SafeAuthUser,
} from "@/lib/api";

const AUTH_USER_QUERY_KEY = ["auth", "user"] as const;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const queryClient = useQueryClient();
  const [pendingEmail, setPendingEmailState] = useState<string | null>(null);
  const [pendingRegistrationToken, setPendingRegistrationToken] = useState<
    string | null
  >(null);
  const [wasExplicitLogout, setWasExplicitLogout] = useState(false);

  useEffect(() => {
    if (!wasExplicitLogout) return;
    const timer = window.setTimeout(() => setWasExplicitLogout(false), 500);
    return () => window.clearTimeout(timer);
  }, [wasExplicitLogout]);

  const setAuthUser = useCallback(
    (user: SafeAuthUser | null) =>
      queryClient.setQueryData<SafeAuthUser | null>(
        AUTH_USER_QUERY_KEY,
        user,
      ),
    [queryClient],
  );

  // Access token lives in memory only. On cold boot, skip network calls for
  // fresh guests (no session hint) and refresh directly when a session hint
  // is present so authenticated reloads avoid a wasted 401 on /auth/me.
  const userQuery = useQuery({
    queryKey: AUTH_USER_QUERY_KEY,
    queryFn: async () => {
      if (!getAccessToken()) {
        if (!hasSessionHint()) {
          return null;
        }
        try {
          await refreshAccessToken();
          const refreshedUser = getInMemoryUser();
          if (refreshedUser) return refreshedUser;
        } catch (err) {
          const status = (err as { response?: { status?: number } })?.response
            ?.status;
          if (status === 401 || status === 403) {
            setAccessToken(null);
            setInMemoryUser(null);
            setSessionHint(false);
          }
          return null;
        }
      }
      return (await authService.getMe()).user;
    },
    retry: false,
    staleTime: Infinity,
    // The auth events below are the only triggers that refetch the session.
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    // Multi-tab synchronization
    const handleBroadcast = (event: MessageEvent<AuthSyncEvent>) => {
      if (event.data?.type === "LOGOUT") {
        setAccessToken(null);
        setInMemoryUser(null);
        setSessionHint(false);
        setAuthUser(null);
        queryClient.removeQueries({
          predicate: (q) => q.queryKey[0] !== "auth",
        });
      } else if (event.data?.type === "REFRESHED") {
        setAccessToken(null);
        setInMemoryUser(null);
        setSessionHint(true);
        void queryClient.invalidateQueries({
          queryKey: AUTH_USER_QUERY_KEY,
        });
      }
    };

    authChannel?.addEventListener("message", handleBroadcast);

    const handleUnauthorized = () => {
      setAuthUser(null);
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== "auth",
      });
    };
    window.addEventListener("foundit:auth-unauthorized", handleUnauthorized);

    return () => {
      authChannel?.removeEventListener("message", handleBroadcast);
      window.removeEventListener(
        "foundit:auth-unauthorized",
        handleUnauthorized,
      );
    };
  }, [queryClient, setAuthUser]);

  const loginMutation = useMutation({ mutationFn: authService.login });
  const registerMutation = useMutation({ mutationFn: authService.register });
  const verifyEmailMutation = useMutation({
    mutationFn: authService.verifyEmail,
  });
  const resendOtpMutation = useMutation({ mutationFn: authService.resendOtp });
  const logoutMutation = useMutation({ mutationFn: authService.logout });

  const login = async (
    email: string,
    password: string,
  ): Promise<{
    success: boolean;
    message?: string;
    role?: Role;
    requiresVerification?: boolean;
  }> => {
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const data = await loginMutation.mutateAsync({
        email: normalizedEmail,
        password,
      });
      setWasExplicitLogout(false);
      setAuthUser(data.user);
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== "auth",
      });
      setPendingEmailState(null);
      setPendingRegistrationToken(null);
      toast.success(`Welcome back, ${data.user.name}!`);
      return {
        success: true,
        role: data.user.role,
      };
    } catch (err: unknown) {
      const status = (
        err as { response?: { status?: number } }
      )?.response?.status;
      const message = extractApiErrorMessage(
        err,
        "Sign in failed. Check your connection.",
      );

      if (status === 403 && message.toLowerCase().includes("not verified")) {
        setPendingEmailState(normalizedEmail);
        setPendingRegistrationToken(null);
        return {
          success: false,
          message,
          requiresVerification: true,
        };
      }

      return {
        success: false,
        message,
      };
    }
  };

  const signup = async (userData: {
    firstName: string;
    middleInitial?: string;
    lastName: string;
    email: string;
    schoolId: string;
    password: string;
  }): Promise<{ success: boolean; message?: string }> => {
    const normalizedEmail = userData.email.trim().toLowerCase();
    const cleanedMiddle = userData.middleInitial?.trim();
    try {
      const data = await registerMutation.mutateAsync({
        firstName: userData.firstName.trim(),
        ...(cleanedMiddle ? { middleInitial: cleanedMiddle } : {}),
        lastName: userData.lastName.trim(),
        email: normalizedEmail,
        schoolId: userData.schoolId.trim(),
        password: userData.password,
      });
      setPendingEmailState(normalizedEmail);
      setPendingRegistrationToken(data.registrationToken ?? null);
      return { success: true, message: data.message };
    } catch (err: unknown) {
      return {
        success: false,
        message: extractApiErrorMessage(
          err,
          "Account registration failed. Please try again.",
        ),
      };
    }
  };

  const checkEmailAvailability = async (
    email: string,
  ): Promise<{ available: boolean; message?: string }> => {
    try {
      return await authService.checkEmail(email);
    } catch (err: unknown) {
      return {
        available: false,
        message: extractApiErrorMessage(
          err,
          "Unable to verify email availability.",
        ),
      };
    }
  };

  const verifyOtp = async (
    code: string,
  ): Promise<{ success: boolean; message?: string; role?: Role }> => {
    const email = pendingEmail;
    if (!email) {
      return {
        success: false,
        message: "No email pending verification. Please register or sign in again.",
      };
    }
    try {
      const data = await verifyEmailMutation.mutateAsync({
        email,
        otp: code.trim(),
        ...(pendingRegistrationToken
          ? { registrationToken: pendingRegistrationToken }
          : {}),
      });
      setAuthUser(data.user);
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== "auth",
      });
      setPendingEmailState(null);
      setPendingRegistrationToken(null);
      toast.success(`Welcome, ${data.user.name}! Your email is verified.`);
      return {
        success: true,
        role: data.user.role,
      };
    } catch (err: unknown) {
      return {
        success: false,
        message: extractApiErrorMessage(
          err,
          "Verification failed. Check the code and try again.",
        ),
      };
    }
  };

  const resendOtp = async (
    emailTarget?: string,
  ): Promise<{ success: boolean; message?: string }> => {
    const email = (emailTarget || pendingEmail)?.trim().toLowerCase();
    if (!email) {
      return { success: false, message: "No email provided." };
    }
    try {
      const data = await resendOtpMutation.mutateAsync({
        email,
        ...(pendingRegistrationToken && email === pendingEmail
          ? { registrationToken: pendingRegistrationToken }
          : {}),
      });
      toast.success(data.message || "A new verification code was sent.");
      return { success: true, message: data.message };
    } catch (err: unknown) {
      const message = extractApiErrorMessage(
        err,
        "Could not resend code. Please wait before trying again.",
      );
      toast.error(message);
      return { success: false, message };
    }
  };

  const markTutorialSeen = useCallback(async () => {
    const current = queryClient.getQueryData<SafeAuthUser | null>(
      AUTH_USER_QUERY_KEY,
    );
    if (current) {
      setAuthUser({ ...current, hasSeenTutorial: true });
    }
    try {
      await authService.markTutorialSeen();
    } catch {
      // Cache stays marked for the session even if network fails momentarily.
    }
  }, [queryClient, setAuthUser]);

  const updateProfile = async (payload: {
    firstName: string;
    middleInitial?: string;
    lastName: string;
  }): Promise<{ success: boolean; message?: string }> => {
    try {
      const data = await authService.updateProfile(payload);
      setAuthUser(data.user);
      toast.success(data.message || "Profile updated.");
      return { success: true, message: data.message };
    } catch (err: unknown) {
      const message = extractApiErrorMessage(
        err,
        "Could not update your profile. Please try again.",
      );
      return { success: false, message };
    }
  };

  const changePassword = async (payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ success: boolean; message?: string }> => {
    try {
      const data = await authService.changePassword(payload);
      setAuthUser(data.user);
      toast.success(data.message || "Password updated.");
      return { success: true, message: data.message };
    } catch (err: unknown) {
      const message = extractApiErrorMessage(
        err,
        "Could not change your password. Please try again.",
      );
      return { success: false, message };
    }
  };

  const logout = async () => {
    setWasExplicitLogout(true);
    try {
      await logoutMutation.mutateAsync();
    } catch {
      // Proceed with local sign-out even if the server request fails.
    } finally {
      setAuthUser(null);
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== "auth",
      });
      setPendingEmailState(null);
      setPendingRegistrationToken(null);
      toast.success("Successfully signed out.");
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user: userQuery.data ?? null,
        isAuthenticated: !!userQuery.data,
        isLoading: userQuery.isPending,
        wasExplicitLogout,
        pendingEmail,
        hasPendingRegistration: Boolean(pendingEmail && pendingRegistrationToken),
        login,
        signup,
        checkEmailAvailability,
        verifyOtp,
        resendOtp,
        markTutorialSeen,
        updateProfile,
        changePassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
