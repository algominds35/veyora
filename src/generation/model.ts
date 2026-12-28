import { z } from "zod";
import { availabilitySchema, currencySchema, pointSchema, roomSchema, templateIdSchema } from "@/engine/schema";

export const sourceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("document"),
    assetId: z.string(),
    filename: z.string(),
    page: z.number().int().positive(),
  }),
  z.object({ kind: z.literal("file"), assetId: z.string(), filename: z.string() }),
  z.object({ kind: z.literal("customer") }),
]);

/**
 * confirmed: the customer entered or approved it.
 * supported: found in the supplied material.
 * uncertain: a plausible reading that needs the customer's confirmation.
 */
export const confidenceLevelSchema = z.enum(["confirmed", "supported", "uncertain"]);

function fact<T extends z.ZodType>(value: T) {
  return z.object({ value, source: sourceSchema, confidence: confidenceLevelSchema });
}

export const roomKindSchema = roomSchema.shape.kind;

export const imageCategorySchema = z.enum([
  "exterior",
  "aerial",
  "master_plan",
  "floor_plan",
  "interior",
  "amenity",
  "surroundings",
  "logo",
  "unknown",
]);

/** A room that is listed with the home and not placed on a plan. */
export const residenceRoomSchema = z.object({
  name: z.string().min(1),
  kind: roomKindSchema,
  areaSqm: z.number().positive().optional(),
});

export const modelResidenceSchema = z.object({
  id: z.string().min(1),
  unitNumber: z.string().min(1),
  name: z.string().min(1),
  typeLabel: z.string().optional(),
  /** Which building it is in, when the development has more than one. */
  building: z.string().min(1).optional(),
  level: z.number().int().optional(),
  /** Every floor it is offered on, when the same home repeats through the building. */
  levels: z.array(z.number().int()).optional(),
  bedrooms: z.number().int().nonnegative().optional(),
  bathrooms: z.number().nonnegative().optional(),
  interiorSqm: z.number().positive().optional(),
  exteriorSqm: z.number().nonnegative().optional(),
  price: z.number().nonnegative().optional(),
  currency: currencySchema.optional(),
  priceOnRequest: z.boolean().optional(),
  availability: availabilitySchema.optional(),
  rooms: z.array(residenceRoomSchema).optional(),
  source: sourceSchema,
  confidence: confidenceLevelSchema,
  /** When the customer last edited or approved this home; a newer inventory file wins over it. */
  confirmedAt: z.string().optional(),
});

export const modelAmenitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  summary: z.string().optional(),
  imageAssetId: z.string().optional(),
  source: sourceSchema,
  confidence: confidenceLevelSchema,
});

export const modelImageSchema = z.object({
  assetId: z.string().min(1),
  category: imageCategorySchema,
  /** Text supplied with the image: its caption or a readable file name. */
  label: z.string().optional(),
  roomKind: roomKindSchema.optional(),
  roomName: z.string().optional(),
  /** Residences this image is known to show. Empty means it is not established. */
  residenceIds: z.array(z.string()),
  /** Set only on true 360° panoramas. */
  projection: z.literal("equirectangular").optional(),
  /** Sets a mood and shows nothing of the property, so buyers never see it. */
  decorative: z.boolean().optional(),
  /** Left out of the showroom by the customer. */
  hidden: z.boolean().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  source: sourceSchema,
  confidence: confidenceLevelSchema,
});

export const planRoomSchema = z.object({
  name: z.string().min(1),
  kind: roomKindSchema,
  areaSqm: z.number().positive().optional(),
  /** Normalized position of the room label on the plan image. */
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  /** The outline of the room, found on the drawing or drawn by the customer. */
  polygon: z.array(pointSchema).min(3).optional(),
  confidence: confidenceLevelSchema,
});

export const markKindSchema = z.enum(["building", "floor", "residence", "amenity", "room", "feature"]);

/** Something pointed out on a picture, which buyers can then select there. */
export const markSchema = z.object({
  assetId: z.string().min(1),
  kind: markKindSchema,
  /** Id of what it opens in the showroom, or of the feature itself. */
  targetId: z.string().min(1),
  label: z.string().min(1).optional(),
  detail: z.string().min(1).optional(),
  position: pointSchema,
  polygon: z.array(pointSchema).min(3).max(60).optional(),
  /** Proposed by image analysis and not yet checked by the customer, so buyers do not see it. */
  suggested: z.boolean().optional(),
});

/** A 3D model file and the names of its parts, which tie them to floors and residences. */
export const modelFileSchema = z.object({
  assetId: z.string().min(1),
  label: z.string().min(1),
  mimeType: z.string(),
  nodes: z.array(z.string()),
  source: sourceSchema,
});

export const modelPlanSchema = z.object({
  assetId: z.string().min(1),
  label: z.string().optional(),
  levelLabel: z.string().optional(),
  residenceIds: z.array(z.string()),
  rooms: z.array(planRoomSchema),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  source: sourceSchema,
  confidence: confidenceLevelSchema,
});

export const noticeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  detail: z.string().min(1),
});

export const propertyFactsSchema = z.object({
  name: fact(z.string().min(1)),
  developer: fact(z.string().min(1)),
  location: fact(z.string().min(1)),
  address: fact(z.string().min(1)),
  description: fact(z.string().min(1)),
  disclaimer: fact(z.string().min(1)),
  completion: fact(z.string().min(1)),
  residenceCount: fact(z.number().int().positive()),
  buildingCount: fact(z.number().int().positive()),
  email: fact(z.email()),
  phone: fact(z.string().min(5)),
  whatsapp: fact(z.string().min(5)),
}).partial();

/**
 * What is known about one development and where each fact came from. The
 * showroom configuration is always rebuilt from this, so corrections made in
 * review survive regeneration.
 */
export const propertyModelSchema = z.object({
  version: z.literal(1),
  method: z.enum(["rules", "ai"]),
  areaUnit: z.enum(["sqm", "sqft"]).default("sqm"),
  templateId: templateIdSchema.optional(),
  facts: propertyFactsSchema,
  residences: z.array(modelResidenceSchema),
  amenities: z.array(modelAmenitySchema),
  images: z.array(modelImageSchema),
  plans: z.array(modelPlanSchema),
  models: z.array(modelFileSchema).default([]),
  marks: z.array(markSchema).default([]),
  notices: z.array(noticeSchema),
  dismissed: z.array(z.string()).default([]),
  /** Items the customer deleted, such as "residence:3B", so a new reading does not bring them back. */
  removed: z.array(z.string()).default([]),
  coverAssetId: z.string().optional(),
});

export type Source = z.infer<typeof sourceSchema>;
export type ConfidenceLevel = z.infer<typeof confidenceLevelSchema>;
export type RoomKind = z.infer<typeof roomKindSchema>;
export type ImageCategory = z.infer<typeof imageCategorySchema>;
export type ModelResidence = z.infer<typeof modelResidenceSchema>;
export type ResidenceRoom = z.infer<typeof residenceRoomSchema>;
export type ModelAmenity = z.infer<typeof modelAmenitySchema>;
export type ModelImage = z.infer<typeof modelImageSchema>;
export type ModelPlan = z.infer<typeof modelPlanSchema>;
export type PlanRoom = z.infer<typeof planRoomSchema>;
export type Mark = z.infer<typeof markSchema>;
export type MarkKind = z.infer<typeof markKindSchema>;
export type ModelFile = z.infer<typeof modelFileSchema>;
export type PropertyFacts = z.infer<typeof propertyFactsSchema>;
export type PropertyModel = z.infer<typeof propertyModelSchema>;

export function slugId(prefix: string, value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${prefix}-${slug || "item"}`;
}
