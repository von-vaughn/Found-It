import api, {
  rawAxios,
  setAccessToken,
  setInMemoryUser,
  setSessionHint,
  broadcastAuthEvent,
  type SafeAuthUser,
} from "@/lib/api";

export interface AuthResponse {
  message: string;
  user: SafeAuthUser;
  accessToken: string;
}

export const authService = {
  async login(credentials: {
    email: string;
    password: string;
  }): Promise<AuthResponse> {
    const { data } = await api.post<AuthResponse>("/auth/login", credentials);
    setAccessToken(data.accessToken);
    setInMemoryUser(data.user);
    setSessionHint(true);
    broadcastAuthEvent({ type: "REFRESHED" });
    return data;
  },

  async checkEmail(
    email: string,
  ): Promise<{ available: boolean; message: string }> {
    try {
      const { data } = await api.post<{ available: boolean; message: string }>(
        "/auth/check-email",
        { email },
      );
      return data;
    } catch (err: unknown) {
      const response = (
        err as {
          response?: {
            status?: number;
            data?: { available?: boolean; message?: string };
          };
        }
      )?.response;
      if (response?.status === 409) {
        return {
          available: false,
          message:
            response.data?.message || "An account with this email already exists.",
        };
      }
      throw err;
    }
  },

  async register(payload: {
    firstName: string;
    middleInitial?: string;
    lastName: string;
    email: string;
    schoolId: string;
    password: string;
  }): Promise<{ message: string; registrationToken?: string }> {
    const { data } = await api.post<{
      message: string;
      registrationToken?: string;
    }>("/auth/register", payload);
    return data;
  },

  async verifyEmail(payload: {
    email: string;
    otp: string;
    registrationToken?: string;
  }): Promise<AuthResponse> {
    const { data } = await api.post<AuthResponse>(
      "/auth/verify-email",
      payload,
    );
    setAccessToken(data.accessToken);
    setInMemoryUser(data.user);
    setSessionHint(true);
    broadcastAuthEvent({ type: "REFRESHED" });
    return data;
  },

  async resendOtp(payload: {
    email: string;
    registrationToken?: string;
  }): Promise<{ message: string }> {
    const { data } = await api.post<{ message: string }>(
      "/auth/resend-otp",
      payload,
    );
    return data;
  },

  async forgotPassword(payload: {
    email: string;
  }): Promise<{ message: string }> {
    const { data } = await api.post<{ message: string }>(
      "/auth/forgot-password",
      payload,
    );
    return data;
  },

  async resetPassword(payload: {
    email: string;
    otp: string;
    newPassword: string;
  }): Promise<{ message: string }> {
    const { data } = await api.post<{ message: string }>(
      "/auth/reset-password",
      payload,
    );
    return data;
  },

  async getMe(): Promise<{ user: SafeAuthUser }> {
    const { data } = await api.get<{ user: SafeAuthUser }>("/auth/me");
    setInMemoryUser(data.user);
    return data;
  },

  async logout(): Promise<void> {
    try {
      await rawAxios.post("/auth/logout");
    } finally {
      setAccessToken(null);
      setInMemoryUser(null);
      setSessionHint(false);
      broadcastAuthEvent({ type: "LOGOUT" });
    }
  },

  async verifyPassword(password: string): Promise<boolean> {
    const { data } = await api.post<{ verified: boolean }>(
      "/auth/verify-password",
      { password },
    );
    return data.verified;
  },

  async markTutorialSeen(): Promise<void> {
    await api.patch<{ hasSeenTutorial: boolean }>("/auth/tutorial-seen");
  },

  async updateProfile(payload: {
    firstName: string;
    middleInitial?: string;
    lastName: string;
  }): Promise<{ message: string; user: SafeAuthUser }> {
    const { data } = await api.patch<{ message: string; user: SafeAuthUser }>(
      "/auth/profile",
      payload,
    );
    setInMemoryUser(data.user);
    return data;
  },

  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<AuthResponse> {
    const { data } = await api.patch<AuthResponse>("/auth/password", payload);
    setAccessToken(data.accessToken);
    setInMemoryUser(data.user);
    setSessionHint(true);
    broadcastAuthEvent({ type: "REFRESHED" });
    return data;
  },
};
