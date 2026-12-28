import { parseShowroomConfig } from "@/engine/parse";
import type { Hotspot, HotspotTarget, MediaAsset, Room, Scene, ShowroomConfig, TemplateId } from "@/engine/schema";
import { TEMPLATES } from "@/engine/templates";
import type { MarkKind, ModelImage, ModelPlan, ModelResidence, PropertyModel } from "./model";
import { slugId } from "./model";
import { matchParts } from "./model-file";
import { buildingImage, buildingsOf, floorsOfHome, openingImage, type StructureBuilding } from "./structure";
import { levelsLabel } from "./vocabulary";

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
  const urban = score(/\b(?:street|row|avenue|square|city|london|new york|paris|mansion block|tower|downtown|brick)\b/gi) + (levels >= 6 ? 2 : 0);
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

const GALLERY_TITLES: Partial<Record<ModelImage["category"], string>> = {
  exterior: "Exterior",
  aerial: "From above",
  surroundings: "The area",
  master_plan: "Map",
};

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

const MARK_TARGETS: Partial<Record<MarkKind, keyof HotspotTarget>> = {
  building: "buildingId",
  floor: "floorId",
  residence: "residenceId",
  amenity: "amenityId",
};

/** Turns marks into hotspots. A mark whose subject has since been removed is left out. */
function markedHotspots(model: PropertyModel, buildings: StructureBuilding[]) {
  const names = new Map<string, string>([
    ...buildings.map((building) => [building.id, building.name] as const),
    ...buildings.flatMap(({ floors }) => floors.map((floor) => [floor.id, floor.label] as const)),
    ...model.residences.map((residence) => [residence.id, residence.name] as const),
    ...model.amenities.map((amenity) => [amenity.id, amenity.name] as const),
  ]);
  return (assetId: string | undefined, kinds: MarkKind[]): Hotspot[] =>
    model.marks.flatMap((mark) => {
      const target = MARK_TARGETS[mark.kind];
      const label = target ? names.get(mark.targetId) : mark.label;
      if (mark.assetId !== assetId || !kinds.includes(mark.kind) || !label || mark.kind === "room") {
        return [];
      }
      return [
        {
          id: `mark-${mark.kind}-${mark.targetId}`,
          label,
          kind: mark.kind,
          detail: mark.detail,
          position: mark.position,
          polygon: mark.polygon,
          target: target ? { [target]: mark.targetId } : {},
          confidence: mark.suggested ? ("suggested" as const) : ("verified" as const),
        },
      ];
    });
}

const PLACES: MarkKind[] = ["building", "amenity", "feature"];

/** Which building a model shows when its file is named after one. */
function modelBuilding(label: string, buildings: StructureBuilding[]): StructureBuilding | undefined {
  return buildings.length > 1
    ? buildings.find((building) => label.toLowerCase().includes(building.name.toLowerCase()))
    : undefined;
}

const sleeps = (kind: Room["kind"]) => kind === "bedroom" || kind === "primary_bedroom";

/** An open space such as "Kitchen & dining" is several rooms in one, and a picture of any of them shows it. */
const OPEN_SPACES: Room["kind"][] = ["living", "dining", "kitchen"];

/** Pictures of this kind of room that the material does not tie to any home. */
function representativesFor(room: Room, images: ModelImage[]): ModelImage[] {
  const named = room.name.toLowerCase();
  if (OPEN_SPACES.includes(room.kind)) {
    const parts = OPEN_SPACES.filter((kind) => kind === room.kind || named.includes(kind));
    return images.filter((image) => image.roomKind && parts.includes(image.roomKind));
  }
  const matches = images.filter((image) =>
    room.kind === "other"
      ? image.roomKind === "other" && named.includes((image.roomName ?? "\n").toLowerCase())
      : image.roomKind === room.kind || (sleeps(room.kind) && image.roomKind !== undefined && sleeps(image.roomKind)),
  );
  const exact = matches.filter((image) => image.roomKind === room.kind);
  return room.kind === "primary_bedroom" && exact.length > 0 ? exact : matches;
}

/** A powder room or a maid's bathroom looks nothing like the bathroom a brochure pictures. */
const isMinor = (name: string) => /\b(?:powder|wc|cloakroom|courtesy|guest wc|maid|staff|service|laundry|utility|storage|store)\b/i.test(name);

/**
 * Rooms come from the plan, from the list of rooms given with a home, and from pictures tied to it.
 * A room with no picture of its own shows one of the same kind, which buyers are told.
 */
function buildRooms(
  residence: ModelResidence,
  position: number,
  plans: ModelPlan[],
  images: ModelImage[],
  untied: ModelImage[],
  marks: ReturnType<typeof markedHotspots>,
) {
  const rooms: Room[] = [];
  const scenes: Scene[] = [];
  const planRooms = new Map<string, string>();
  const panoramas = new Map<string, string>();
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

  if (rooms.length === 0) {
    residence.rooms?.forEach((entry) => add(entry.name, entry.kind, entry.areaSqm));
  }

  // Ordinary pictures settle the rooms first, so a panorama joins the room it was taken in.
  for (const image of images.toSorted((a, b) => Number(Boolean(a.projection)) - Number(Boolean(b.projection)))) {
    const kind = image.roomKind ?? "other";
    const label = (image.label ?? "").toLowerCase();
    const sameKind = rooms.filter((room) => room.kind === kind);
    const room =
      sameKind.find((candidate) => label.includes(candidate.name.toLowerCase())) ??
      (sameKind.length === 1 && kind !== "other" ? sameKind[0] : undefined) ??
      add(image.roomName ?? image.label ?? "Interior", kind);
    if (!image.projection) {
      room.galleryAssetIds.push(image.assetId);
    } else if (!panoramas.has(room.id)) {
      panoramas.set(room.id, image.assetId);
    }
  }

  const seen = new Map<string, number>();
  for (const room of rooms) {
    if (room.galleryAssetIds.length > 0 || panoramas.has(room.id) || isMinor(room.name)) {
      continue;
    }
    const choices = representativesFor(room, untied);
    const kind = sleeps(room.kind) ? "bedroom" : room.kind;
    const turn = seen.get(kind) ?? 0;
    seen.set(kind, turn + 1);
    // Homes start at different pictures and rooms take the next one, so few of them look the same.
    const image = choices[(position + turn) % choices.length];
    if (image) {
      room.galleryAssetIds.push(image.assetId);
      room.representative = true;
    }
  }

  for (const room of rooms) {
    const panoramaAssetId = panoramas.get(room.id);
    scenes.push(
      scene({
        id: room.sceneId,
        type: "room",
        title: room.name,
        mediaAssetId: room.galleryAssetIds[0],
        hotspots: marks(room.galleryAssetIds[0], ["feature"]),
        panoramaAssetId,
        panoramaHotspots: panoramaAssetId ? marks(panoramaAssetId, ["feature"]) : undefined,
        residenceId: residence.id,
        roomId: room.id,
      }),
    );
  }
  return { rooms, scenes, planRooms, panoramas };
}

export function assembleShowroom(model: PropertyModel, identity: AssembleIdentity): ShowroomConfig {
  const { facts } = model;
  const name = facts.name?.value ?? identity.fallbackName;
  const templateId = chooseTemplate(model);
  const visible = model.images.filter((image) => !image.hidden);
  const buildings = buildingsOf(model, name);
  const floors = buildings.flatMap((building) => building.floors);
  const hasFloors = floors.length > 0;
  const marks = markedHotspots(model, buildings);
  const hero = openingImage(model, buildings);
  const usedAssets = new Set<string>(hero ? [hero.assetId] : []);

  const models = model.models.map((file) => ({ file, building: modelBuilding(file.label, buildings) }));
  const sceneModel = (building: StructureBuilding | undefined): Scene["model"] => {
    const file = models.find((entry) => entry.building === building)?.file;
    if (!file) {
      return undefined;
    }
    usedAssets.add(file.assetId);
    return { assetId: file.assetId, nodes: matchParts(file.nodes, buildings, model) };
  };

  const residences: ShowroomConfig["residences"] = [];
  const rooms: Room[] = [];
  const floorPlans: ShowroomConfig["floorPlans"] = [];
  const scenes: Scene[] = [
    scene({
      id: "scene-exterior",
      type: buildings.length > 1 || hero?.category === "aerial" ? "development" : "exterior",
      title: name,
      mediaAssetId: hero?.projection ? undefined : hero?.assetId,
      hotspots: hero?.projection ? [] : marks(hero?.assetId, PLACES),
      panoramaAssetId: hero?.projection && hero.assetId,
      panoramaHotspots: hero?.projection && marks(hero.assetId, PLACES),
      model: sceneModel(undefined),
      transition: { type: "zoom", durationMs: 900 },
    }),
  ];

  // A panorama puts buyers inside one particular room, so it never stands for another.
  const untied = visible.filter(
    (image) => image.category === "interior" && image.residenceIds.length === 0 && !image.projection && image.confidence !== "uncertain",
  );
  const represented = new Set<string>();

  for (const [position, source] of model.residences.entries()) {
    const plans = model.plans.filter((plan) => plan.residenceIds.includes(source.id));
    const images = visible.filter(
      (image) => image.category === "interior" && image.residenceIds.includes(source.id),
    );
    const built = buildRooms(source, position, plans, images, untied, marks);
    const pictured = new Set(
      built.rooms.filter((room) => room.galleryAssetIds.length > 0 || built.panoramas.has(room.id)).map((room) => room.id),
    );
    built.panoramas.forEach((assetId) => usedAssets.add(assetId));
    built.rooms.forEach((room) => room.galleryAssetIds.forEach((id) => (room.representative ? represented : usedAssets).add(id)));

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
                    polygon: room.polygon,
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
    const floor = floors.find((entry) => entry.residenceIds.includes(source.id));
    residences.push({
      id: source.id,
      buildingId: floor?.buildingId,
      floorId: floor?.id,
      floorsLabel: source.levels && source.levels.length > 1 ? (levelsLabel(floorsOfHome(source)) ?? undefined) : undefined,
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

  const placed = buildings.filter((building) => building.floors.length > 0);
  for (const building of placed) {
    const image = buildingImage(model, building, buildings);
    if (image) {
      usedAssets.add(image.assetId);
    }
    const targets = new Set([...building.floors.map((floor) => floor.id), ...building.residenceIds]);
    scenes.push(
      scene({
        id: buildings.length > 1 ? `scene-${building.id}` : "scene-residences",
        type: "floor_explorer",
        title: buildings.length > 1 ? building.name : "Select a floor",
        buildingId: building.id,
        mediaAssetId: image?.projection ? undefined : image?.assetId,
        hotspots: marks(image?.assetId, ["floor", "residence"]).filter(({ target }) =>
          targets.has(target.floorId ?? target.residenceId ?? ""),
        ),
        model: buildings.length > 1 ? sceneModel(building) : undefined,
      }),
    );
  }
  if (residences.length > 0 && placed.length === 0) {
    scenes.push(
      scene({
        id: "scene-residences",
        type: "residence_selector",
        title: "Select a residence",
        mediaAssetId: hero?.projection ? undefined : hero?.assetId,
      }),
    );
  }

  const sitePlan = visible.find((image) => image.category === "master_plan");
  if (sitePlan) {
    usedAssets.add(sitePlan.assetId);
    scenes.push(
      scene({
        id: "scene-site-map",
        type: "site_map",
        title: sitePlan.label ?? "Map",
        mediaAssetId: sitePlan.assetId,
        hotspots: marks(sitePlan.assetId, ["building", "floor", "residence", "amenity"]),
      }),
    );
  }

  const visibleIds = new Set(visible.map((image) => image.assetId));
  const amenities = model.amenities.map((entry) => {
    const imageAssetId =
      entry.imageAssetId && visibleIds.has(entry.imageAssetId) ? entry.imageAssetId : undefined;
    const amenity = { ...entry, imageAssetId };
    const panoramaAssetId = visible.find(
      (image) => image.projection && image.category === "amenity" && slugId("amenity", image.label ?? "") === entry.id,
    )?.assetId;
    for (const id of [imageAssetId, panoramaAssetId]) {
      if (id) usedAssets.add(id);
    }
    scenes.push(
      scene({
        id: `scene-${amenity.id}`,
        type: "amenity",
        title: amenity.name,
        mediaAssetId: amenity.imageAssetId,
        hotspots: marks(amenity.imageAssetId, ["feature"]),
        panoramaAssetId,
        panoramaHotspots: panoramaAssetId ? marks(panoramaAssetId, ["feature"]) : undefined,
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
  // The property comes before the area around it.
  const isAround = (image: ModelImage) => Number(image.category === "surroundings");
  for (const image of visible.toSorted((a, b) => isAround(a) - isAround(b))) {
    if (usedAssets.has(image.assetId) || ["logo", "unknown", "floor_plan"].includes(image.category)) {
      continue;
    }
    usedAssets.add(image.assetId);
    scenes.push(
      scene({
        id: `scene-gallery-${image.assetId}`,
        type: "gallery",
        title: image.roomName ?? image.label ?? GALLERY_TITLES[image.category] ?? name,
        ...(image.projection
          ? { panoramaAssetId: image.assetId, panoramaHotspots: marks(image.assetId, PLACES) }
          : { mediaAssetId: image.assetId, hotspots: marks(image.assetId, PLACES) }),
      }),
    );
  }

  const logo = visible.find((image) => image.category === "logo");
  if (logo) {
    usedAssets.add(logo.assetId);
  }
  const plansByAsset = new Map(model.plans.map((plan) => [plan.assetId, plan]));
  const imagesByAsset = new Map(model.images.map((image) => [image.assetId, image]));
  const filesByAsset = new Map(model.models.map((file) => [file.assetId, file]));
  const assets: MediaAsset[] = [...new Set([...usedAssets, ...represented])].map((id): MediaAsset => {
    const file = filesByAsset.get(id);
    if (file) {
      return { id, kind: "model_3d", src: assetUrl(id), alt: `3D model of ${name}`, mimeType: file.mimeType };
    }
    const plan = plansByAsset.get(id);
    const image = imagesByAsset.get(id);
    return {
      id,
      kind: plan ? "floor_plan" : image?.projection ? "panorama" : ASSET_KIND[image?.category ?? "unknown"],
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
      disclaimer: facts.disclaimer?.value,
    },
    description: facts.description?.value,
    assets,
    buildings: hasFloors
      ? buildings.map((building) => ({
          id: building.id,
          name: building.name,
          floorIds: building.floors.map((floor) => floor.id),
        }))
      : [],
    floors,
    residences,
    rooms,
    floorPlans,
    amenities,
    scenes,
    entrySceneId: "scene-exterior",
  });
}
