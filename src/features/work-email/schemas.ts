import { z } from "zod";
import { WORK_CODE_LENGTH } from "@/features/work-email/length";

const uuid = z.string().uuid();

export const startSchema = z.object({
  organizationId: uuid,
  email: z.string().trim().min(3).max(254),
});

export const confirmSchema = z.object({
  organizationId: uuid,
  code: z.string().regex(new RegExp(`^\\d{${WORK_CODE_LENGTH}}$`)),
});

export const removeSchema = z.object({ confirmationId: uuid });
