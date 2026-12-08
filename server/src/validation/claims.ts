import { z } from "zod";
import { isTrustedImageUrl } from "../utils/image-blur";
import { pastOrTodayDateSchema } from "./dates";

const claimTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:MM");

const trustedEvidenceUrlSchema = z
  .string()
  .trim()
  .url("Evidence must be an image URL")
  .max(2048)
  .refine(isTrustedImageUrl, "Evidence URL must come from approved storage.");

export const createClaimSchema = z.object({
  itemId: z.string().uuid("itemId must be a UUID"),
  claimantTitle: z
    .string()
    .trim()
    .min(1, "What is it? is required")
    .max(100, "What is it? must be at most 100 characters"),
  color: z.string().trim().min(1).max(50).optional(),
  building: z.string().trim().min(1).max(100).optional(),
  dateLost: pastOrTodayDateSchema,
  timeLost: claimTimeSchema,
  location: z
    .string()
    .trim()
    .min(1, "Location lost is required")
    .max(500, "Location lost must be at most 500 characters"),
  details: z
    .string()
    .trim()
    .max(2000, "Description must be at most 2000 characters")
    .default(""),
  importantDetails: z
    .string()
    .trim()
    .min(1, "Important details are required")
    .max(2000, "Important details must be at most 2000 characters"),
  evidence: z.array(trustedEvidenceUrlSchema).max(4).optional(),
});

export const updateClaimSchema = createClaimSchema.omit({ itemId: true });

export const createWalkInClaimSchema = z.discriminatedUnion("mode", [
  z.object({
    itemId: z.string().uuid("itemId must be a UUID"),
    mode: z.literal("account"),
    userId: z.string().uuid("Select a valid school user account"),
    notes: z.string().trim().max(500, "Notes must be at most 500 characters").optional(),
  }),
  z.object({
    itemId: z.string().uuid("itemId must be a UUID"),
    mode: z.literal("guest"),
    fullName: z.string().trim().min(2, "Full name is required").max(120),
    schoolId: z
      .string()
      .trim()
      .min(5, "School ID must be at least 5 characters")
      .max(30, "School ID must be at most 30 characters"),
    contact: z.string().trim().max(120, "Contact must be at most 120 characters").optional(),
    notes: z.string().trim().max(500, "Notes must be at most 500 characters").optional(),
  }),
]);
