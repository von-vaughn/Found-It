import { createContext } from "react";
import type { SafeAuthUser } from "@/lib/api";

export const SCHOOL_EMAIL_DOMAINS = ["@wmsu.edu.ph"] as const;

export const isSchoolEmail = (email: string): boolean => {
  const parts = email.trim().toLowerCase().split("@");
  return parts.length === 2 && parts[1] === "wmsu.edu.ph";
};

export type Role = SafeAuthUser["role"];

export interface AuthContextType {
  user: SafeAuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  wasExplicitLogout: boolean;
  pendingEmail: string | null;
  hasPendingRegistration: boolean;
  login: (
    email: string,
    password: string,
  ) => Promise<{
    success: boolean;
    message?: string;
    role?: Role;
    requiresVerification?: boolean;
  }>;
  signup: (userData: {
    firstName: string;
    middleInitial?: string;
    lastName: string;
    email: string;
    schoolId: string;
    password: string;
  }) => Promise<{ success: boolean; message?: string }>;
  checkEmailAvailability: (
    email: string,
  ) => Promise<{ available: boolean; message?: string }>;
  verifyOtp: (code: string) => Promise<{ success: boolean; message?: string; role?: Role }>;
  resendOtp: (email?: string) => Promise<{ success: boolean; message?: string }>;
  markTutorialSeen: () => Promise<void>;
  updateProfile: (payload: {
    firstName: string;
    middleInitial?: string;
    lastName: string;
  }) => Promise<{ success: boolean; message?: string }>;
  changePassword: (payload: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
