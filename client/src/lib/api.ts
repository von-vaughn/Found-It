import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from "axios";

export interface SafeAuthUser {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email: string;
  role: "school_user" | "staff" | "admin";
  isActive: boolean;
  isVerified: boolean;
  hasSeenTutorial?: boolean;
  schoolId?: string;
  studentId?: string;
  avatar?: string;
  createdAt: string;
  updatedAt: string;
}

// In-memory access token storage (never written to localStorage)
let inMemoryAccessToken: string | null = null;
let inMemoryUser: SafeAuthUser | null = null;

export const setAccessToken = (token: string | null) => {
  inMemoryAccessToken = token;
};

export const getAccessToken = (): string | null => inMemoryAccessToken;

export const setInMemoryUser = (user: SafeAuthUser | null) => {
  inMemoryUser = user;
};

export const getInMemoryUser = (): SafeAuthUser | null => inMemoryUser;

const SESSION_HINT_KEY = "foundit_has_session";

export function hasSessionHint(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      window.localStorage.getItem(SESSION_HINT_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function setSessionHint(active: boolean): void {
  try {
    if (typeof window === "undefined") return;
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, "1");
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Storage may be unavailable in restricted contexts.
  }
}

// Multi-tab synchronization channel (sends events only, never tokens or user data)
export type AuthSyncEvent = { type: "REFRESHED" } | { type: "LOGOUT" };

export const authChannel =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("foundit_auth_sync")
    : null;

export function broadcastAuthEvent(event: AuthSyncEvent) {
  authChannel?.postMessage(event);
}

// Raw Axios instance without interceptors for refresh requests
export const rawAxios: AxiosInstance = axios.create({
  baseURL: "/api",
  withCredentials: true,
  headers: {
    "X-Requested-With": "XMLHttpRequest",
  },
});

let refreshPromise: Promise<string> | null = null;

/**
 * Executes token refresh serialized across open tabs using the Web Locks API.
 * When multiple tabs reload concurrently or encounter 401s, they queue on the
 * "foundit_refresh" lock. The first tab rotates the cookie; subsequent tabs
 * seamlessly pick up the rotated cookie from the shared browser cookie jar.
 */
export function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise;

  const performRefresh = async (): Promise<string> => {
    const { data } = await rawAxios.post<{
      user: SafeAuthUser;
      accessToken: string;
    }>("/auth/refresh");

    setAccessToken(data.accessToken);
    setInMemoryUser(data.user);
    setSessionHint(true);
    broadcastAuthEvent({ type: "REFRESHED" });
    return data.accessToken;
  };

  if (typeof navigator !== "undefined" && navigator.locks) {
    refreshPromise = navigator.locks
      .request("foundit_refresh", performRefresh)
      .finally(() => {
        refreshPromise = null;
      });
  } else {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

// Main Axios instance with CSRF headers, credentials, and silent refresh interceptor
const api: AxiosInstance = axios.create({
  baseURL: "/api",
  withCredentials: true,
  headers: {
    "X-Requested-With": "XMLHttpRequest",
  },
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Explicit list of unauthenticated endpoints that should NEVER trigger a 401 refresh retry
const NO_RETRY_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/check-email",
  "/auth/verify-email",
  "/auth/resend-otp",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/refresh",
  "/auth/logout",
];

/**
 * Extracts the most specific error message from an Axios/API error response,
 * preferring field-level validation messages over generic "Validation failed".
 */
export function extractApiErrorMessage(err: unknown, fallback: string): string {
  const data = (
    err as {
      response?: {
        data?: { message?: string; errors?: Array<{ message?: string }> };
      };
    }
  )?.response?.data;
  const fieldMessage = data?.errors?.find((item) => item?.message)?.message;
  return fieldMessage || data?.message || fallback;
}

// `/auth/me` is the one authenticated request intentionally sent without an
// access token on a new page load. Its 401 is the signal to restore the
// in-memory token from the httpOnly refresh cookie.
const SESSION_BOOTSTRAP_PATHS = ["/auth/me"];

/**
 * Returns true when the failing request was sent without a token — i.e. it was
 * an intentionally unauthenticated (public) call that just happens to hit a
 * route the server responds to with 401 when no token is present.  We must NOT
 * retry these: there is nothing to refresh.
 */
function wasSentWithoutToken(config: InternalAxiosRequestConfig): boolean {
  const authHeader = config.headers?.Authorization;
  return !authHeader || authHeader === 'Bearer null';
}

function isSessionBootstrapRequest(config: InternalAxiosRequestConfig): boolean {
  return SESSION_BOOTSTRAP_PATHS.some((path) => config.url?.includes(path));
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    if (!originalRequest) return Promise.reject(error);

    const isExcluded = NO_RETRY_PATHS.some((path) =>
      originalRequest.url?.includes(path),
    );

    const shouldRefresh =
      !wasSentWithoutToken(originalRequest) ||
      isSessionBootstrapRequest(originalRequest);

    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !isExcluded &&
      shouldRefresh
    ) {
      originalRequest._retry = true;
      try {
        const newAccessToken = await refreshAccessToken();
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return api(originalRequest);
      } catch (refreshErr) {
        const status = (refreshErr as { response?: { status?: number } })
          ?.response?.status;
        if (status === 401 || status === 403) {
          setAccessToken(null);
          setInMemoryUser(null);
          setSessionHint(false);
          broadcastAuthEvent({ type: "LOGOUT" });
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("foundit:auth-unauthorized"));
          }
        }
        return Promise.reject(refreshErr);
      }
    }

    return Promise.reject(error);
  },
);

export default api;
