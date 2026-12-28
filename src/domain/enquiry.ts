import { z } from "zod";

const optionalText = (limit: number) =>
  z.string().trim().max(limit).optional().transform((value) => value || undefined);

/** What a buyer sends from a published showroom. */
export const enquiryInputSchema = z.object({
  intent: z.enum(["viewing", "enquiry"]),
  residenceId: z.string().max(200).optional(),
  name: z.string().trim().min(2, "Enter your name.").max(120),
  email: z.email("Enter a valid email address.").max(200),
  phone: optionalText(40),
  preferredDate: z.iso.date("Choose a valid date.").optional(),
  message: optionalText(2000),
  /** Hidden from people, so anything in it was written by a program. */
  website: z.string().max(500).optional(),
});

export type EnquiryInput = z.input<typeof enquiryInputSchema>;

export type EnquiryRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  intent: "viewing" | "enquiry";
  /** As the buyer saw it, so a later rename does not change what they asked about. */
  residenceName: string | null;
  name: string;
  email: string;
  phone: string | null;
  preferredDate: string | null;
  message: string | null;
  createdAt: string;
};
