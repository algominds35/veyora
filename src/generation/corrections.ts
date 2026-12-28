import { z } from "zod";
import { availabilitySchema, currencySchema, pointSchema, templateIdSchema } from "@/engine/schema";
import {
  imageCategorySchema,
  markKindSchema,
  propertyFactsSchema,
  roomKindSchema,
  slugId,
  type Mark,
  type ModelResidence,
  type PlanRoom,
  type PropertyModel,
  type Source,
} from "./model";
import { residenceIdentity, residenceKey, unitKey } from "./rules/residences";
import { buildingsOf } from "./structure";
import { markGroup } from "./suggestions";

const factField = z.enum(
  Object.keys(propertyFactsSchema.shape) as [
    keyof typeof propertyFactsSchema.shape,
    ...Array<keyof typeof propertyFactsSchema.shape>,
  ],
);

/** null clears a value; a missing key leaves it unchanged. */
const residencePatchSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    typeLabel: z.string().trim().min(1).max(60).nullable(),
    building: z.string().trim().min(1).max(60).nullable(),
    level: z.number().int().min(-10).max(200).nullable(),
    /** Every floor, for a home that is offered on more than one. Changing only the floor clears it. */
    levels: z.array(z.number().int().min(-10).max(200)).min(2).max(200).nullable(),
    bedrooms: z.number().int().min(0).max(50).nullable(),
    bathrooms: z.number().min(0).max(50).nullable(),
    interiorSqm: z.number().positive().max(100_000).nullable(),
    exteriorSqm: z.number().min(0).max(100_000).nullable(),
    price: z.number().min(0).max(1e12).nullable(),
    currency: currencySchema.nullable(),
    priceOnRequest: z.boolean().nullable(),
    availability: availabilitySchema.nullable(),
  })
  .partial()
  .strict();

const markInputSchema = z.object({
  kind: markKindSchema,
  /** Left out for a new feature or a new room. A room on a plan is known by its position in the list. */
  targetId: z.string().min(1).max(200).optional(),
  label: z.string().trim().min(1).max(60).optional(),
  detail: z.string().trim().min(1).max(240).optional(),
  roomKind: roomKindSchema.optional(),
  position: pointSchema,
  polygon: z.array(pointSchema).min(3).max(60).optional(),
});

const ids = z.array(z.string()).max(2000);

export const correctionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("set_fact"),
    field: factField,
    value: z.union([z.string().trim().max(2000), z.number()]).nullable(),
  }),
  z.object({ type: z.literal("confirm_fact"), field: factField }),
  z.object({
    type: z.literal("update_residences"),
    updates: z.array(z.object({ ids: ids.min(1), patch: residencePatchSchema })).min(1).max(2000),
  }),
  z.object({ type: z.literal("add_residence"), unitNumber: z.string().trim().min(1).max(40) }),
  z.object({ type: z.literal("remove_residence"), id: z.string() }),
  z.object({
    type: z.literal("set_image"),
    assetId: z.string(),
    category: imageCategorySchema,
    roomKind: roomKindSchema.optional(),
    label: z.string().trim().max(120).optional(),
    residenceIds: ids,
  }),
  z.object({ type: z.literal("hide_image"), assetId: z.string(), hidden: z.boolean() }),
  z.object({ type: z.literal("set_cover"), assetId: z.string() }),
  z.object({ type: z.literal("set_plan"), assetId: z.string(), residenceIds: ids }),
  z.object({ type: z.literal("set_marks"), assetId: z.string(), marks: z.array(markInputSchema).min(1).max(200) }),
  z.object({ type: z.literal("confirm_marks"), assetId: z.string() }),
  z.object({ type: z.literal("remove_mark"), assetId: z.string(), kind: markKindSchema, targetId: z.string() }),
  z.object({ type: z.literal("add_amenity"), name: z.string().trim().min(2).max(80) }),
  z.object({ type: z.literal("remove_amenity"), id: z.string() }),
  z.object({ type: z.literal("set_template"), templateId: templateIdSchema }),
  z.object({ type: z.literal("dismiss"), id: z.string().max(100_000) }),
]);

export type Correction = z.infer<typeof correctionSchema>;
export type MarkInput = z.infer<typeof markInputSchema>;
export type ResidencePatch = z.infer<typeof residencePatchSchema>;

export class CorrectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CorrectionError";
  }
}

const CUSTOMER: Source = { kind: "customer" };

const ROOM_NAMES: Record<z.infer<typeof roomKindSchema>, string | undefined> = {
  living: "Living room",
  kitchen: "Kitchen",
  dining: "Dining room",
  bedroom: "Bedroom",
  primary_bedroom: "Primary bedroom",
  bathroom: "Bathroom",
  terrace: "Terrace",
  gallery: "Gallery",
  other: undefined,
};

function without(list: string[], value: string): string[] {
  return list.filter((entry) => entry !== value);
}

function setPlanRooms(rooms: PlanRoom[], marks: MarkInput[]): PlanRoom[] {
  const next = [...rooms];
  for (const mark of marks) {
    const existing = mark.targetId === undefined ? undefined : next[Number(mark.targetId)];
    const name = mark.label ?? existing?.name;
    if (!name || (mark.targetId !== undefined && !existing)) {
      throw new CorrectionError(name ? "That room is no longer on this plan." : "Give this room a name.");
    }
    const room: PlanRoom = {
      ...existing,
      name,
      kind: mark.roomKind ?? existing?.kind ?? "other",
      x: mark.position.x,
      y: mark.position.y,
      polygon: mark.polygon,
      confidence: "confirmed",
    };
    if (existing) {
      next[Number(mark.targetId)] = room;
    } else {
      next.push(room);
    }
  }
  return next;
}

function toMark(model: PropertyModel, assetId: string, { roomKind: _roomKind, ...input }: MarkInput): Mark {
  void _roomKind;
  if (input.kind === "feature") {
    if (!input.label) {
      throw new CorrectionError("Say what this detail is.");
    }
    return { ...input, assetId, targetId: input.targetId ?? slugId("feature", input.label) };
  }
  const buildings = buildingsOf(model, "");
  const known: Partial<Record<Mark["kind"], string[]>> = {
    building: buildings.map((building) => building.id),
    floor: buildings.flatMap((building) => building.floors.map((floor) => floor.id)),
    residence: model.residences.map((residence) => residence.id),
    amenity: model.amenities.map((amenity) => amenity.id),
  };
  if (!input.targetId || !known[input.kind]?.includes(input.targetId)) {
    throw new CorrectionError("What you marked is no longer part of this project.");
  }
  return { ...input, assetId, targetId: input.targetId };
}

const markKey = (mark: Pick<Mark, "assetId" | "kind" | "targetId">) => `${mark.assetId}/${mark.kind}/${mark.targetId}`;

/** Applies one customer edit. Whatever they touch becomes confirmed and survives regeneration. */
export function applyCorrection(
  model: PropertyModel,
  correction: Correction,
  now = new Date().toISOString(),
): PropertyModel {
  const knownResidences = (list: string[]) => {
    const known = new Set(model.residences.map((residence) => residence.id));
    if (list.some((id) => !known.has(id))) {
      throw new CorrectionError("That residence is no longer part of this project.");
    }
    return [...new Set(list)];
  };
  const missingMedia = () => new CorrectionError("That image is no longer part of this project.");

  switch (correction.type) {
    case "set_fact": {
      const key = `fact:${correction.field}`;
      const facts = { ...model.facts };
      if (correction.value === null || correction.value === "") {
        delete facts[correction.field];
        return { ...model, facts, removed: [...without(model.removed, key), key] };
      }
      const parsed = propertyFactsSchema.safeParse({
        [correction.field]: { value: correction.value, source: CUSTOMER, confidence: "confirmed" },
      });
      if (!parsed.success) {
        throw new CorrectionError(
          correction.field === "email" ? "Enter a valid email address." : "That value is not valid.",
        );
      }
      return { ...model, facts: { ...facts, ...parsed.data }, removed: without(model.removed, key) };
    }
    case "confirm_fact": {
      const fact = model.facts[correction.field];
      if (!fact) {
        throw new CorrectionError("There is nothing to confirm for this detail.");
      }
      return {
        ...model,
        facts: { ...model.facts, [correction.field]: { ...fact, confidence: "confirmed" } },
      };
    }
    case "update_residences": {
      const patches = new Map<string, ResidencePatch>();
      for (const { ids: targets, patch } of correction.updates) {
        for (const id of knownResidences(targets)) {
          patches.set(id, { ...patches.get(id), ...patch });
        }
      }
      return {
        ...model,
        residences: model.residences.map((residence) => {
          const patch = patches.get(residence.id);
          if (!patch) {
            return residence;
          }
          const merged = { ...residence, ...("level" in patch ? { levels: null } : {}), ...patch, confidence: "confirmed", confirmedAt: now };
          return Object.fromEntries(
            Object.entries(merged).filter(([, value]) => value !== null),
          ) as ModelResidence;
        }),
      };
    }
    case "add_residence": {
      const identity = residenceIdentity(correction.unitNumber);
      const key = unitKey(identity.unitNumber);
      const id = slugId("residence", identity.name);
      if (!key || model.residences.some((item) => unitKey(item.unitNumber) === key || item.id === id)) {
        throw new CorrectionError("A residence with that number already exists.");
      }
      return {
        ...model,
        residences: [
          ...model.residences,
          { id, ...identity, source: CUSTOMER, confidence: "confirmed", confirmedAt: now },
        ],
        removed: without(model.removed, `residence:${key}`),
      };
    }
    case "remove_residence": {
      knownResidences([correction.id]);
      const residence = model.residences.find((item) => item.id === correction.id)!;
      const untie = <T extends { residenceIds: string[] }>(item: T): T => ({
        ...item,
        residenceIds: without(item.residenceIds, correction.id),
      });
      return {
        ...model,
        residences: model.residences.filter((item) => item !== residence),
        images: model.images.map(untie),
        plans: model.plans.map(untie),
        removed: [...model.removed, `residence:${residenceKey(residence)}`],
      };
    }
    case "set_image": {
      const image = model.images.find((item) => item.assetId === correction.assetId);
      if (!image) {
        throw missingMedia();
      }
      const interior = correction.category === "interior";
      const residenceIds = knownResidences(correction.residenceIds);
      const label = correction.label || image.label;
      const others = model.images.filter((item) => item !== image);
      const amenities = model.amenities.filter((item) => item.imageAssetId !== image.assetId);

      if (correction.category === "floor_plan") {
        return {
          ...model,
          images: others,
          amenities,
          plans: [
            ...model.plans,
            {
              assetId: image.assetId,
              label: label ?? "Floor plan",
              residenceIds,
              rooms: [],
              width: image.width,
              height: image.height,
              source: image.source,
              confidence: "confirmed",
            },
          ],
        };
      }
      if (correction.category === "amenity") {
        if (!label) {
          throw new CorrectionError("Give this amenity a name.");
        }
        amenities.push({
          id: slugId("amenity", label),
          name: label,
          imageAssetId: image.projection
            ? amenities.find((item) => item.id === slugId("amenity", label))?.imageAssetId
            : image.assetId,
          source: image.source,
          confidence: "confirmed",
        });
      }
      const sameRoom = correction.roomKind === image.roomKind;
      return {
        ...model,
        amenities: [...new Map(amenities.map((item) => [item.id, item])).values()],
        images: model.images.map((item) =>
          item === image
            ? {
                ...item,
                category: correction.category,
                label,
                roomKind: interior ? correction.roomKind : undefined,
                roomName: interior
                  ? ((sameRoom ? image.roomName : undefined) ??
                    (correction.roomKind && ROOM_NAMES[correction.roomKind]))
                  : undefined,
                residenceIds: interior ? residenceIds : [],
                hidden: undefined,
                confidence: "confirmed",
              }
            : item,
        ),
      };
    }
    case "hide_image": {
      if (!model.images.some((item) => item.assetId === correction.assetId)) {
        throw missingMedia();
      }
      return {
        ...model,
        images: model.images.map((item) =>
          item.assetId === correction.assetId
            ? { ...item, hidden: correction.hidden || undefined, confidence: "confirmed" }
            : item,
        ),
      };
    }
    case "set_cover": {
      if (!model.images.some((item) => item.assetId === correction.assetId && !item.hidden)) {
        throw missingMedia();
      }
      return { ...model, coverAssetId: correction.assetId };
    }
    case "set_plan": {
      if (!model.plans.some((item) => item.assetId === correction.assetId)) {
        throw new CorrectionError("That floor plan is no longer part of this project.");
      }
      const residenceIds = knownResidences(correction.residenceIds);
      return {
        ...model,
        plans: model.plans.map((plan) =>
          plan.assetId === correction.assetId
            ? {
                ...plan,
                residenceIds,
                rooms: plan.rooms.map((room) => ({ ...room, confidence: "confirmed" })),
                confidence: "confirmed",
              }
            : plan,
        ),
      };
    }
    case "set_marks": {
      const plan = model.plans.find((item) => item.assetId === correction.assetId);
      if (plan) {
        if (correction.marks.some((mark) => mark.kind !== "room")) {
          throw new CorrectionError("Only rooms can be marked on a floor plan.");
        }
        const rooms = setPlanRooms(plan.rooms, correction.marks);
        return {
          ...model,
          plans: model.plans.map((item) => (item === plan ? { ...plan, rooms, confidence: "confirmed" } : item)),
        };
      }
      if (!model.images.some((item) => item.assetId === correction.assetId)) {
        throw missingMedia();
      }
      const marks = new Map(model.marks.map((mark) => [markKey(mark), mark]));
      for (const input of correction.marks) {
        const mark = toMark(model, correction.assetId, input);
        marks.set(markKey(mark), mark);
      }
      return { ...model, marks: [...marks.values()] };
    }
    case "confirm_marks":
      return {
        ...model,
        marks: model.marks.map((mark) => (mark.assetId === correction.assetId ? { ...mark, suggested: undefined } : mark)),
      };
    case "remove_mark":
      return {
        ...model,
        removed: correction.kind === "room" ? model.removed : [...without(model.removed, markGroup(correction)), markGroup(correction)],
        marks: model.marks.filter((mark) => markKey(mark) !== markKey(correction)),
        plans:
          correction.kind === "room"
            ? model.plans.map((plan) =>
                plan.assetId === correction.assetId
                  ? {
                      ...plan,
                      rooms: plan.rooms.filter((_, index) => String(index) !== correction.targetId),
                      confidence: "confirmed",
                    }
                  : plan,
              )
            : model.plans,
      };
    case "add_amenity": {
      const id = slugId("amenity", correction.name);
      if (model.amenities.some((item) => item.id === id)) {
        throw new CorrectionError("That amenity is already listed.");
      }
      return {
        ...model,
        amenities: [...model.amenities, { id, name: correction.name, source: CUSTOMER, confidence: "confirmed" }],
        removed: without(model.removed, `amenity:${id}`),
      };
    }
    case "remove_amenity":
      return {
        ...model,
        amenities: model.amenities.filter((item) => item.id !== correction.id),
        removed: [...without(model.removed, `amenity:${correction.id}`), `amenity:${correction.id}`],
      };
    case "set_template":
      return { ...model, templateId: correction.templateId };
    case "dismiss":
      return { ...model, dismissed: [...without(model.dismissed, correction.id), correction.id] };
  }
}
