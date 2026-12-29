import { z } from "zod";

export const normalizedCoordinateSchema = z.number().min(0).max(1);

export const pointSchema = z.object({
  x: normalizedCoordinateSchema,
  y: normalizedCoordinateSchema,
});

/** ISO 4217 code. */
export const currencySchema = z.string().regex(/^[A-Z]{3}$/);

export const availabilitySchema = z.enum([
  "available",
  "reserved",
  "sold",
  "coming_soon",
]);

export const visualizationModeSchema = z.enum([
  "image_cinematic",
  "cinematic_film",
  "panorama",
  "realtime_3d",
]);

export const templateIdSchema = z.enum([
  "signature",
  "modern",
  "riviera",
  "metropolitan",
]);

export const publicationStatusSchema = z.enum([
  "draft",
  "preview",
  "published",
  "unpublished",
]);

export const assetKindSchema = z.enum([
  "exterior",
  "facade",
  "aerial",
  "floor_plan",
  "interior",
  "amenity",
  "panorama",
  "model_3d",
  "cinematic_video",
  "logo",
  "other",
]);

export const sceneTypeSchema = z.enum([
  /** The whole site: several buildings, gardens and shared places. */
  "development",
  "exterior",
  "floor_explorer",
  "residence_selector",
  "floor_plan",
  "room",
  "amenity",
  "gallery",
  /** A plan of the site, used for the map buyers find their way with. */
  "site_map",
  "booking",
]);

export const hotspotKindSchema = z.enum([
  "building",
  "floor",
  "residence",
  "room",
  "amenity",
  "navigation",
  /** Something worth pointing out in a picture, such as a material. It explains and leads nowhere. */
  "feature",
]);

export const confidenceSchema = z.enum(["verified", "suggested", "unverified"]);

export const mediaAssetSchema = z.object({
  id: z.string().min(1),
  kind: assetKindSchema,
  src: z.string().min(1),
  alt: z.string().min(1),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  mimeType: z.string().optional(),
  focalPoint: pointSchema.optional(),
});

export const brandingSchema = z.object({
  displayName: z.string().min(1),
  wordmark: z.string().min(1),
  accent: z.string().min(1),
  ink: z.string().min(1),
  paper: z.string().min(1),
  logoAssetId: z.string().optional(),
});

export const contactSchema = z.object({
  email: z.string().email().optional(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  address: z.string().optional(),
});

export const hotspotTargetSchema = z.object({
  sceneId: z.string().optional(),
  buildingId: z.string().optional(),
  floorId: z.string().optional(),
  residenceId: z.string().optional(),
  roomId: z.string().optional(),
  amenityId: z.string().optional(),
});

export const hotspotSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: hotspotKindSchema,
  detail: z.string().min(1).optional(),
  /** Share of the width and height of the image it is on. In a panorama that is a direction. */
  position: pointSchema,
  polygon: z.array(pointSchema).min(3).optional(),
  target: hotspotTargetSchema,
  confidence: confidenceSchema.default("verified"),
});

/** Parts of a 3D model that stand for something buyers can open, by the name they have in the file. */
export const sceneModelSchema = z.object({
  assetId: z.string().min(1),
  nodes: z.array(z.object({ node: z.string().min(1), target: hotspotTargetSchema })).default([]),
});

export const transitionSchema = z.object({
  type: z.enum(["crossfade", "zoom", "cut"]).default("crossfade"),
  durationMs: z.number().int().positive().default(700),
});

export const sceneSchema = z.object({
  id: z.string().min(1),
  type: sceneTypeSchema,
  title: z.string().min(1),
  summary: z.string().optional(),
  mediaAssetId: z.string().optional(),
  /** A full equirectangular panorama of the same place, with places marked on that image. */
  panoramaAssetId: z.string().optional(),
  panoramaHotspots: z.array(hotspotSchema).optional(),
  /** An approved cinematic film of this view. The still image remains the fallback and the place hotspots are marked on. */
  cinematicVideoAssetId: z.string().optional(),
  cinematicApproved: z.boolean().optional(),
  model: sceneModelSchema.optional(),
  floorPlanId: z.string().optional(),
  buildingId: z.string().optional(),
  floorId: z.string().optional(),
  residenceId: z.string().optional(),
  roomId: z.string().optional(),
  amenityId: z.string().optional(),
  hotspots: z.array(hotspotSchema).default([]),
  visualizationMode: visualizationModeSchema,
  transition: transitionSchema.default({ type: "crossfade", durationMs: 700 }),
});

export const roomSchema = z.object({
  id: z.string().min(1),
  residenceId: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum([
    "living",
    "kitchen",
    "dining",
    "bedroom",
    "primary_bedroom",
    "bathroom",
    "terrace",
    "gallery",
    "other",
  ]),
  areaSqm: z.number().positive().optional(),
  sceneId: z.string().min(1),
  galleryAssetIds: z.array(z.string()).default([]),
  /** The picture shows this kind of room in the development and may be of another home. */
  representative: z.boolean().optional(),
});

export const floorPlanSchema = z.object({
  id: z.string().min(1),
  residenceId: z.string().min(1),
  levelLabel: z.string().min(1),
  assetId: z.string().min(1),
  sceneId: z.string().min(1),
});

export const residenceSchema = z.object({
  id: z.string().min(1),
  buildingId: z.string().min(1).optional(),
  floorId: z.string().min(1).optional(),
  /** Said when the same home is offered on several floors, such as "Floors 2–25". */
  floorsLabel: z.string().min(1).optional(),
  unitNumber: z.string().min(1),
  name: z.string().min(1),
  typeLabel: z.string().min(1).optional(),
  bedrooms: z.number().int().nonnegative().optional(),
  bathrooms: z.number().nonnegative().optional(),
  interiorSqm: z.number().positive().optional(),
  exteriorSqm: z.number().nonnegative().optional(),
  price: z.number().nonnegative().optional(),
  currency: currencySchema.optional(),
  priceOnRequest: z.boolean().optional(),
  availability: availabilitySchema.optional(),
  floorPlanIds: z.array(z.string()).default([]),
  roomIds: z.array(z.string()).default([]),
  isDuplex: z.boolean().default(false),
});

export const floorSchema = z.object({
  id: z.string().min(1),
  buildingId: z.string().min(1),
  level: z.number().int(),
  label: z.string().min(1),
  residenceIds: z.array(z.string()).default([]),
});

export const buildingSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  floorIds: z.array(z.string()).default([]),
});

export const amenitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  summary: z.string().min(1).optional(),
  sceneId: z.string().min(1).optional(),
  assetId: z.string().min(1).optional(),
});

/**
 * Every fact is optional because brochures routinely omit them. An absent value
 * is hidden from buyers and raised for review; it is never defaulted.
 */
export const developmentSpecsSchema = z.object({
  locationLabel: z.string().min(1).optional(),
  residenceCount: z.number().int().positive().optional(),
  buildingCount: z.number().int().positive().optional(),
  completionLabel: z.string().min(1).optional(),
  developerName: z.string().min(1).optional(),
  /** Unit buyers see. Areas are always stored in square metres. */
  areaUnit: z.enum(["sqm", "sqft"]).optional(),
  /** The small print of the supplied material, repeated for buyers as written. */
  disclaimer: z.string().min(1).optional(),
  /** Present only for invented demonstrations; also labels prices and areas. */
  fictionalNotice: z.string().min(1).optional(),
});

export const showroomConfigSchema = z.object({
  schemaVersion: z.literal(1),
  organizationId: z.string().min(1),
  developmentId: z.string().min(1),
  slug: z.string().min(1),
  publicationStatus: publicationStatusSchema,
  templateId: templateIdSchema,
  preferredMode: visualizationModeSchema.optional(),
  branding: brandingSchema,
  contact: contactSchema,
  specs: developmentSpecsSchema,
  description: z.string().min(1).optional(),
  assets: z.array(mediaAssetSchema).default([]),
  buildings: z.array(buildingSchema).default([]),
  floors: z.array(floorSchema).default([]),
  residences: z.array(residenceSchema).default([]),
  rooms: z.array(roomSchema).default([]),
  floorPlans: z.array(floorPlanSchema).default([]),
  amenities: z.array(amenitySchema).default([]),
  scenes: z.array(sceneSchema).min(1),
  entrySceneId: z.string().min(1),
});

export type Point = z.infer<typeof pointSchema>;
export type Currency = z.infer<typeof currencySchema>;
export type Availability = z.infer<typeof availabilitySchema>;
export type VisualizationMode = z.infer<typeof visualizationModeSchema>;
export type TemplateId = z.infer<typeof templateIdSchema>;
export type PublicationStatus = z.infer<typeof publicationStatusSchema>;
export type MediaAsset = z.infer<typeof mediaAssetSchema>;
export type Branding = z.infer<typeof brandingSchema>;
export type Contact = z.infer<typeof contactSchema>;
export type Hotspot = z.infer<typeof hotspotSchema>;
export type HotspotTarget = z.infer<typeof hotspotTargetSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type Room = z.infer<typeof roomSchema>;
export type FloorPlan = z.infer<typeof floorPlanSchema>;
export type Residence = z.infer<typeof residenceSchema>;
export type Floor = z.infer<typeof floorSchema>;
export type Building = z.infer<typeof buildingSchema>;
export type Amenity = z.infer<typeof amenitySchema>;
export type ShowroomConfig = z.infer<typeof showroomConfigSchema>;
