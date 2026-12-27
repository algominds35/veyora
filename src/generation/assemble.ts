import { parseShowroomConfig } from "@/engine/parse";
import type { MediaAsset, Room, Scene, ShowroomConfig, TemplateId } from "@/engine/schema";
import { TEMPLATES } from "@/engine/templates";
import type { ModelImage, ModelPlan, ModelResidence, PropertyModel } from "./model";
import { slugId } from "./model";

export type AssembleIdentity = {
  organizationId: string;
  developmentId: string;
  slug: string;
  /** The project name, used when the material does not state one. */
  fallbackName: string;
};

export function assetUrl(assetId: string): string {
  return `/api/assets/${assetId}`;
}

export function chooseTemplate(model: PropertyModel): TemplateId {
  if (model.templateId) {
    return model.templateId;
  }
  const text = [
    model.facts.location?.value,
    model.facts.address?.value,
    model.facts.description?.value,
    ...model.residences.slice(0, 4).map((residence) => residence.name),
  ].join(" ");
  const score = (pattern: RegExp) => (text.match(pattern) ?? []).length;
  const levels = new Set(model.residences.map((residence) => residence.level).filter((level) => level !== undefined)).size;
  const coastal = score(/\b(?:sea|bay|coast\w*|costa|beach|harbou?r|marina|waterfront|island|cala|riviera|villas?|resort)\b/gi);
  const urban = score(/\b(?:street|row|avenue|square|city|london|new york|paris|mansion block|tower|downtown|brick)\b/gi) + (levels >= 4 ? 2 : 0);
  const modern = score(/\b(?:contemporary|minimal\w*|modern\w*|glass|concrete)\b/gi);
  const ranked = (
    [
      ["riviera", coastal],
      ["metropolitan", urban],
      ["modern", modern],
    ] as Array<[TemplateId, number]>
  ).sort((a, b) => b[1] - a[1]);
  return ranked[0]![1] >= 2 ? ranked[0]![0] : "signature";
}

const HERO_ORDER: Array<ModelImage["category"]> = ["exterior", "aerial", "surroundings", "amenity", "interior"];

function heroImage(images: ModelImage[]): ModelImage | undefined {
  for (const category of HERO_ORDER) {
    const candidates = images.filter((image) => image.category === category);
    if (candidates.length > 0) {
      return candidates.sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
    }
  }
  return undefined;
}

function scene(value: Omit<Scene, "hotspots" | "visualizationMode" | "transition"> & Partial<Scene>): Scene {
  return {
    hotspots: [],
    visualizationMode: "image_cinematic",
    transition: { type: "crossfade", durationMs: 700 },
    ...value,
  };
}

function altText(image: ModelImage, name: string): string {
  return image.label ? `${image.label}, ${name}` : `${name} ${image.category.replace("_", " ")}`;
}

const ASSET_KIND: Record<ModelImage["category"], MediaAsset["kind"]> = {
  exterior: "exterior",
  aerial: "aerial",
  master_plan: "other",
  floor_plan: "floor_plan",
  interior: "interior",
  amenity: "amenity",
  surroundings: "other",
  logo: "logo",
  unknown: "other",
};

function levelLabel(level: number): string {
  return level === 0 ? "Ground floor" : `Floor ${level}`;
}

/** Rooms come only from plan labels and from images tied to this residence. */
function buildRooms(residence: ModelResidence, plans: ModelPlan[], images: ModelImage[]) {
  const rooms: Room[] = [];
  const scenes: Scene[] = [];
  const planRooms = new Map<string, string>();
  const used = new Set<string>();
  const unique = (name: string) => {
    const base = slugId(residence.id, name);
    let id = base;
    for (let suffix = 2; used.has(id); suffix += 1) {
      id = `${base}-${suffix}`;
    }
    used.add(id);
    return id;
  };
  const add = (name: string, kind: Room["kind"], areaSqm?: number) => {
    const id = unique(name);
    const room: Room = { id, residenceId: residence.id, name, kind, areaSqm, sceneId: `${id}-scene`, galleryAssetIds: [] };
    rooms.push(room);
    return room;
  };

  plans.forEach((plan) =>
    plan.rooms.forEach((entry, index) => {
      planRooms.set(`${plan.assetId}:${index}`, add(entry.name, entry.kind, entry.areaSqm).id);
    }),
  );

  for (const image of images) {
    const kind = image.roomKind ?? "other";
    const label = (image.label ?? "").toLowerCase();
    const sameKind = rooms.filter((room) => room.kind === kind && kind !== "other");
    const room =
      sameKind.find((candidate) => label.includes(candidate.name.toLowerCase())) ??
      (sameKind.length === 1 ? sameKind[0] : undefined) ??
      add(image.roomName ?? image.label ?? "Interior", kind);
    room.galleryAssetIds.push(image.assetId);
  }

  for (const room of rooms) {
    scenes.push(
      scene({
        id: room.sceneId,
        type: "room",
        title: room.name,
        mediaAssetId: room.galleryAssetIds[0],
        residenceId: residence.id,
        roomId: room.id,
      }),
    );
  }
  return { rooms, scenes, planRooms };
}

export function assembleShowroom(model: PropertyModel, identity: AssembleIdentity): ShowroomConfig {
  const { facts } = model;
  const name = facts.name?.value ?? identity.fallbackName;
  const templateId = chooseTemplate(model);
  const visible = model.images.filter((image) => !image.hidden);
  const hero = visible.find((image) => image.assetId === model.coverAssetId) ?? heroImage(visible);
  const levels = [...new Set(model.residences.flatMap((residence) => (residence.level === undefined ? [] : [residence.level])))].sort((a, b) => a - b);
  const buildingId = "building-main";
  const hasFloors = levels.length > 0;

  const residences: ShowroomConfig["residences"] = [];
  const rooms: Room[] = [];
  const floorPlans: ShowroomConfig["floorPlans"] = [];
  const scenes: Scene[] = [
    scene({
      id: "scene-exterior",
      type: "exterior",
      title: name,
      mediaAssetId: hero?.assetId,
      transition: { type: "zoom", durationMs: 900 },
    }),
  ];
  const usedAssets = new Set<string>(hero ? [hero.assetId] : []);

  for (const source of model.residences) {
    const plans = model.plans.filter((plan) => plan.residenceIds.includes(source.id));
    const images = visible.filter(
      (image) => image.category === "interior" && image.residenceIds.includes(source.id),
    );
    const built = buildRooms(source, plans, images);
    const pictured = new Set(built.rooms.filter((room) => room.galleryAssetIds.length > 0).map((room) => room.id));
    built.rooms.forEach((room) => room.galleryAssetIds.forEach((id) => usedAssets.add(id)));

    plans.forEach((plan, planIndex) => {
      const planId = `${source.id}-plan-${planIndex + 1}`;
      usedAssets.add(plan.assetId);
      floorPlans.push({
        id: planId,
        residenceId: source.id,
        levelLabel: plan.levelLabel ?? (plans.length > 1 ? `Plan ${planIndex + 1}` : "Floor plan"),
        assetId: plan.assetId,
        sceneId: `${planId}-scene`,
      });
      scenes.push(
        scene({
          id: `${planId}-scene`,
          type: "floor_plan",
          title: plan.levelLabel ?? "Floor plan",
          floorPlanId: planId,
          mediaAssetId: plan.assetId,
          residenceId: source.id,
          hotspots: plan.rooms.flatMap((room, index) => {
            const roomId = built.planRooms.get(`${plan.assetId}:${index}`)!;
            return pictured.has(roomId)
              ? [
                  {
                    id: `${planId}-hotspot-${index + 1}`,
                    label: room.name,
                    kind: "room" as const,
                    position: { x: room.x, y: room.y },
                    target: { roomId },
                    confidence: room.confidence === "uncertain" ? ("suggested" as const) : ("verified" as const),
                  },
                ]
              : [];
          }),
        }),
      );
    });

    rooms.push(...built.rooms);
    scenes.push(...built.scenes);
    residences.push({
      id: source.id,
      buildingId: hasFloors && source.level !== undefined ? buildingId : undefined,
      floorId: source.level === undefined ? undefined : `floor-${source.level}`,
      unitNumber: source.unitNumber,
      name: source.name,
      typeLabel: source.typeLabel,
      bedrooms: source.bedrooms,
      bathrooms: source.bathrooms,
      interiorSqm: source.interiorSqm,
      exteriorSqm: source.exteriorSqm,
      price: source.currency ? source.price : undefined,
      currency: source.price === undefined ? undefined : source.currency,
      priceOnRequest: source.priceOnRequest,
      availability: source.availability,
      floorPlanIds: plans.map((_, index) => `${source.id}-plan-${index + 1}`),
      roomIds: built.rooms.map((room) => room.id),
      isDuplex: plans.length > 1 && new Set(plans.map((plan) => plan.levelLabel)).size > 1,
    });
  }

  if (residences.length > 0) {
    scenes.push(
      scene({
        id: "scene-residences",
        type: hasFloors ? "floor_explorer" : "residence_selector",
        title: hasFloors ? "Select a floor" : "Select a residence",
        mediaAssetId: hero?.assetId,
      }),
    );
  }

  const visibleIds = new Set(visible.map((image) => image.assetId));
  const amenities = model.amenities.map((entry) => {
    const imageAssetId =
      entry.imageAssetId && visibleIds.has(entry.imageAssetId) ? entry.imageAssetId : undefined;
    const amenity = { ...entry, imageAssetId };
    if (imageAssetId) {
      usedAssets.add(imageAssetId);
    }
    scenes.push(
      scene({
        id: `scene-${amenity.id}`,
        type: "amenity",
        title: amenity.name,
        mediaAssetId: amenity.imageAssetId,
        amenityId: amenity.id,
      }),
    );
    return {
      id: amenity.id,
      name: amenity.name,
      summary: amenity.summary,
      sceneId: `scene-${amenity.id}`,
      assetId: amenity.imageAssetId,
    };
  });

  // Images with no established residence still show, without claiming one.
  for (const image of visible) {
    if (usedAssets.has(image.assetId) || ["logo", "unknown", "floor_plan"].includes(image.category)) {
      continue;
    }
    usedAssets.add(image.assetId);
    scenes.push(
      scene({
        id: `scene-gallery-${image.assetId}`,
        type: "gallery",
        title: image.roomName ?? image.label ?? (image.category === "exterior" ? "Exterior" : name),
        mediaAssetId: image.assetId,
      }),
    );
  }

  const logo = visible.find((image) => image.category === "logo");
  if (logo) {
    usedAssets.add(logo.assetId);
  }
  const plansByAsset = new Map(model.plans.map((plan) => [plan.assetId, plan]));
  const imagesByAsset = new Map(model.images.map((image) => [image.assetId, image]));
  const assets: MediaAsset[] = [...usedAssets].map((id) => {
    const plan = plansByAsset.get(id);
    const image = imagesByAsset.get(id);
    return {
      id,
      kind: plan ? "floor_plan" : ASSET_KIND[image?.category ?? "unknown"],
      src: assetUrl(id),
      alt: plan ? (plan.label ?? `${name} floor plan`) : image ? altText(image, name) : name,
      width: plan?.width ?? image?.width,
      height: plan?.height ?? image?.height,
    };
  });

  return parseShowroomConfig({
    schemaVersion: 1,
    organizationId: identity.organizationId,
    developmentId: identity.developmentId,
    slug: identity.slug,
    publicationStatus: "draft",
    templateId,
    branding: {
      displayName: name,
      wordmark: name.toUpperCase(),
      ...TEMPLATES[templateId].palette,
      logoAssetId: logo?.assetId,
    },
    contact: {
      email: facts.email?.value,
      phone: facts.phone?.value,
      whatsapp: facts.whatsapp?.value.replace(/\D/g, "") || undefined,
      address: facts.address?.value,
    },
    specs: {
      locationLabel: facts.location?.value,
      residenceCount: facts.residenceCount?.value,
      buildingCount: facts.buildingCount?.value,
      completionLabel: facts.completion?.value,
      developerName: facts.developer?.value,
      areaUnit: model.areaUnit,
    },
    description: facts.description?.value,
    assets,
    buildings: hasFloors
      ? [{ id: buildingId, name, floorIds: levels.map((level) => `floor-${level}`) }]
      : [],
    floors: levels.map((level) => ({
      id: `floor-${level}`,
      buildingId,
      level,
      label: levelLabel(level),
      residenceIds: model.residences.filter((residence) => residence.level === level).map((residence) => residence.id),
    })),
    residences,
    rooms,
    floorPlans,
    amenities,
    scenes,
    entrySceneId: "scene-exterior",
  });
}
