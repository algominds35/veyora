import { z } from "zod";
import { availabilitySchema } from "@/engine/schema";
import { imageCategorySchema, roomKindSchema } from "../model";

function cited<T extends z.ZodType>(value: T) {
  return z.object({ value, page: z.number().int(), quote: z.string() }).nullable();
}

// Structured output requires every key, so absent values are null rather than optional.
export const documentReadingSchema = z.object({
  facts: z.object({
    name: cited(z.string()),
    developer: cited(z.string()),
    location: cited(z.string()),
    address: cited(z.string()),
    description: cited(z.string()),
    completion: cited(z.string()),
    residenceCount: cited(z.number().int()),
    buildingCount: cited(z.number().int()),
    email: cited(z.string()),
    phone: cited(z.string()),
    whatsapp: cited(z.string()),
  }),
  residences: z.array(
    z.object({
      unitNumber: z.string(),
      name: z.string().nullable(),
      typeLabel: z.string().nullable(),
      level: z.number().int().nullable(),
      bedrooms: z.number().int().nullable(),
      bathrooms: z.number().nullable(),
      interiorArea: z.number().nullable(),
      exteriorArea: z.number().nullable(),
      areaUnit: z.enum(["sqm", "sqft"]).nullable(),
      price: z.number().nullable(),
      currency: z.string().nullable(),
      priceOnRequest: z.boolean().nullable(),
      availability: availabilitySchema.nullable(),
      page: z.number().int(),
    }),
  ),
  amenities: z.array(
    z.object({ name: z.string(), summary: z.string().nullable(), page: z.number().int() }),
  ),
});

const position = z.object({ x: z.number(), y: z.number() });

export const imageReadingSchema = z.object({
  images: z.array(
    z.object({
      imageId: z.string(),
      category: imageCategorySchema,
      roomKind: roomKindSchema.nullable(),
      description: z.string(),
      certain: z.boolean(),
      planRooms: z.array(
        z.object({ name: z.string(), kind: roomKindSchema, x: z.number(), y: z.number() }),
      ),
      outlines: z.array(
        z.object({
          building: z.string().nullable(),
          edges: z.array(z.object({ top: position, ground: position })),
        }),
      ),
      features: z.array(
        z.object({ name: z.string(), detail: z.string().nullable(), x: z.number(), y: z.number() }),
      ),
    }),
  ),
});

export type DocumentReading = z.infer<typeof documentReadingSchema>;
export type ImageReading = z.infer<typeof imageReadingSchema>["images"][number];
