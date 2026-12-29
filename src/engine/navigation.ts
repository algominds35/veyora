import { imageUrl } from "./images";
import type { ShowroomIndex } from "./index-config";
import type {
  Building,
  Floor,
  FloorPlan,
  Hotspot,
  HotspotTarget,
  MediaAsset,
  Point,
  Residence,
  Room,
  Scene,
  ShowroomConfig,
} from "./schema";

export type View =
  | { kind: "exterior" }
  | { kind: "floors"; buildingId?: string }
  | { kind: "residences"; floorId?: string }
  /** `floorId` is where the buyer came from, because one home can be offered on many floors. */
  | { kind: "plan"; residenceId: string; planId?: string; floorId?: string }
  | { kind: "room"; residenceId: string; roomId: string; floorId?: string }
  | { kind: "amenities"; amenityId: string }
  | { kind: "gallery"; sceneId: string };

export type ModelMedia = {
  src: string;
  /** Named parts buyers can open from this view. */
  regions: { node: string; hotspot: Hotspot }[];
  /** Parts the camera should frame. Empty means the whole model. */
  focus: string[];
};

export type SceneMedia = {
  /** Empty when only a panorama or a model was supplied. */
  src: string;
  alt: string;
  hotspots: Hotspot[];
  focalPoint?: Point;
  /** Part of the picture the camera should move to. */
  focus?: Point[];
  panorama?: { src: string; start?: Point; hotspots: Hotspot[] };
  model?: ModelMedia;
  /** Present only after the customer has approved the film. */
  cinematic?: { src: string };
};

/** Where a buyer is, from the whole site down to one room. */
export type Place = {
  building?: Building;
  floor?: Floor;
  residence?: Residence;
  room?: Room;
  amenityId?: string;
};

/** The first screen of the residence search, or null when no residences were supplied. */
export function residenceEntryView(config: ShowroomConfig): View | null {
  if (config.residences.length === 0) {
    return null;
  }
  const first = config.floors.find((floor) => floor.residenceIds.length > 0);
  return first ? { kind: "floors", buildingId: first.buildingId } : { kind: "residences" };
}

/** Residences on a floor, or every residence when the floor is not known. */
export function residencesForView(
  config: ShowroomConfig,
  index: ShowroomIndex,
  floorId: string | undefined,
): Residence[] {
  if (!floorId) {
    return config.residences;
  }
  return (index.floors.get(floorId)?.residenceIds ?? [])
    .map((id) => index.residences.get(id))
    .filter((residence): residence is Residence => residence !== undefined);
}

export function floorsOf(config: ShowroomConfig, buildingId: string | undefined): Floor[] {
  return buildingId ? config.floors.filter((floor) => floor.buildingId === buildingId) : config.floors;
}

export function residencesOf(config: ShowroomConfig, buildingId: string): Residence[] {
  const ids = new Set(floorsOf(config, buildingId).flatMap((floor) => floor.residenceIds));
  return config.residences.filter((residence) => ids.has(residence.id));
}

/** Residences whose floor is unknown would otherwise be unreachable from the floor list. */
export function hasUnplacedResidences(config: ShowroomConfig): boolean {
  const placed = new Set(config.floors.flatMap((floor) => floor.residenceIds));
  return config.residences.some((residence) => !placed.has(residence.id));
}

export function residenceView(residence: Residence, floorId?: string): View {
  return { kind: "plan", residenceId: residence.id, planId: residence.floorPlanIds[0], floorId };
}

export function targetView(target: HotspotTarget, config: ShowroomConfig, index: ShowroomIndex): View | null {
  const { buildingId, floorId, residenceId, roomId, amenityId, sceneId } = target;
  if (roomId) {
    const room = index.rooms.get(roomId);
    return room ? { kind: "room", residenceId: room.residenceId, roomId } : null;
  }
  if (residenceId) {
    const residence = index.residences.get(residenceId);
    return residence ? residenceView(residence) : null;
  }
  if (floorId) {
    return { kind: "residences", floorId };
  }
  if (buildingId) {
    return { kind: "floors", buildingId };
  }
  if (amenityId) {
    return { kind: "amenities", amenityId };
  }
  const scene = sceneId ? index.scenes.get(sceneId) : undefined;
  if (scene?.type === "floor_explorer" || scene?.type === "residence_selector") {
    return residenceEntryView(config);
  }
  return scene?.type === "exterior" || scene?.type === "development" ? { kind: "exterior" } : null;
}

export function placeOf(view: View, config: ShowroomConfig, index: ShowroomIndex): Place {
  const above = (floor: Floor | undefined) => ({ floor, building: index.buildings.get(floor?.buildingId ?? "") });
  switch (view.kind) {
    case "floors":
      return { building: index.buildings.get(view.buildingId ?? "") ?? config.buildings[0] };
    case "residences":
      return above(index.floors.get(view.floorId ?? ""));
    case "plan":
    case "room": {
      const residence = index.residences.get(view.residenceId);
      return {
        ...above(index.floors.get(view.floorId ?? residence?.floorId ?? "")),
        residence,
        room: view.kind === "room" ? index.rooms.get(view.roomId) : undefined,
      };
    }
    case "amenities":
      return { amenityId: view.amenityId };
    default:
      return {};
  }
}

/** The hotspot that leads to where the buyer just was, so the camera can pull back from it. */
export function hotspotToward(hotspots: Hotspot[], place: Place): Hotspot | undefined {
  const leadsTo = (key: keyof HotspotTarget, id: string | undefined) =>
    id ? hotspots.find((hotspot) => hotspot.target[key] === id) : undefined;
  return (
    leadsTo("roomId", place.room?.id) ??
    leadsTo("residenceId", place.residence?.id) ??
    leadsTo("floorId", place.floor?.id) ??
    leadsTo("buildingId", place.building?.id) ??
    leadsTo("amenityId", place.amenityId)
  );
}

const DEPTH: Record<View["kind"], number> = {
  exterior: 0,
  floors: 1,
  amenities: 1,
  gallery: 1,
  residences: 2,
  plan: 3,
  room: 4,
};

export function isStepBack(from: View, to: View): boolean {
  return DEPTH[to.kind] < DEPTH[from.kind];
}

/** Property images that are not tied to a particular residence or amenity. */
export function galleryScenes(config: ShowroomConfig): Scene[] {
  return config.scenes.filter((scene) => scene.type === "gallery" && (scene.mediaAssetId ?? scene.panoramaAssetId));
}

/** Places a buyer can go to from a picture of the site. */
export function placesOn(scene: Scene): Hotspot[] {
  return scene.hotspots.filter((hotspot) => hotspot.confidence === "verified" && hotspot.kind !== "feature");
}

/** A drawn site plan, or the picture of the whole development once places are marked on it. */
export function siteMapScene(config: ShowroomConfig): Scene | undefined {
  const withPicture = config.scenes.filter((scene) => scene.mediaAssetId);
  return (
    withPicture.find((scene) => scene.type === "site_map") ??
    withPicture.find((scene) => scene.type === "development" && placesOn(scene).length > 0)
  );
}

/** The picture that stands for a room in small sizes. */
export function roomAsset(room: Room, index: ShowroomIndex): MediaAsset | undefined {
  const scene = index.scenes.get(room.sceneId);
  return index.assets.get(scene?.mediaAssetId ?? room.galleryAssetIds[0] ?? scene?.panoramaAssetId ?? "");
}

export function roomHasImage(room: Room, index: ShowroomIndex): boolean {
  return roomAsset(room, index) !== undefined;
}

/**
 * A region drawn on a building claims that a floor or residence is really there, so buyers only
 * see the ones a person has verified. Everything else stays reachable from the lists.
 */
function verified(hotspots: Hotspot[] | undefined, kind?: Hotspot["kind"]): Hotspot[] {
  return (hotspots ?? []).filter(
    (hotspot) => hotspot.confidence === "verified" && (kind === undefined || hotspot.kind === kind),
  );
}

/** The picture of one building, or a picture that is not tied to any building. */
function buildingScene(config: ShowroomConfig, buildingId: string | undefined): Scene | undefined {
  const scenes = config.scenes.filter((scene) => scene.type === "floor_explorer");
  if (!buildingId) {
    return scenes[0];
  }
  return (
    scenes.find((scene) => scene.buildingId === buildingId) ??
    scenes.find((scene) => !scene.buildingId) ??
    (config.buildings.length < 2 ? scenes[0] : undefined)
  );
}

/** The plan that shows a room, and where the room is on it. */
export function planForRoom(
  room: Room,
  index: ShowroomIndex,
): { plan: FloorPlan; hotspot?: Hotspot } | null {
  const plans = (index.residences.get(room.residenceId)?.floorPlanIds ?? [])
    .map((id) => index.floorPlans.get(id))
    .filter((plan): plan is FloorPlan => plan !== undefined);
  for (const plan of plans) {
    const hotspot = index.scenes.get(plan.sceneId)?.hotspots.find((entry) => entry.target.roomId === room.id);
    if (hotspot) return { plan, hotspot };
  }
  return plans[0] ? { plan: plans[0] } : null;
}

/** On a home with several levels, the rooms that are not known to be on another level. */
export function roomsOnPlan(
  rooms: Room[],
  planId: string | undefined,
  residence: Residence,
  index: ShowroomIndex,
): Room[] {
  const drawnOn = (id: string) =>
    new Set((index.scenes.get(index.floorPlans.get(id)?.sceneId ?? "")?.hotspots ?? []).map((entry) => entry.target.roomId));
  if (!planId || residence.floorPlanIds.length < 2) {
    return rooms;
  }
  const here = drawnOn(planId);
  const elsewhere = residence.floorPlanIds.filter((id) => id !== planId).map(drawnOn);
  return rooms.filter((room) => here.has(room.id) || !elsewhere.some((level) => level.has(room.id)));
}

function describeTarget(target: HotspotTarget, index: ShowroomIndex): Pick<Hotspot, "label" | "kind"> {
  const { residenceId = "", floorId = "", buildingId = "", amenityId = "" } = target;
  const residence = index.residences.get(residenceId);
  if (residence) return { label: residence.name, kind: "residence" };
  const floor = index.floors.get(floorId);
  if (floor) return { label: floor.label, kind: "floor" };
  const building = index.buildings.get(buildingId);
  if (building) return { label: building.name, kind: "building" };
  return { label: index.amenities.get(amenityId)?.name ?? "", kind: "amenity" };
}

/** A model is one continuous scene: the camera moves through it, and each view opens other parts. */
function modelForView(view: View, config: ShowroomConfig, index: ShowroomIndex): ModelMedia | undefined {
  const { building } = placeOf(view, config, index);
  const scenes = config.scenes.filter((scene) => scene.model);
  const scene =
    scenes.find((entry) => entry.buildingId !== undefined && entry.buildingId === building?.id) ??
    scenes.find((entry) => !entry.buildingId);
  const asset = index.assets.get(scene?.model?.assetId ?? "");
  if (!scene?.model || !asset) {
    return undefined;
  }

  const parts = (accept: (target: HotspotTarget) => boolean) =>
    scene.model!.nodes.filter(({ target }) => accept(target));
  const floors = parts(
    ({ floorId }) => floorId !== undefined && (!building || index.floors.get(floorId)?.buildingId === building.id),
  );
  const places = parts((target) => target.buildingId !== undefined || target.amenityId !== undefined);
  let open = floors;
  let focus: typeof floors = [];

  if (view.kind === "exterior") {
    open = places.some(({ target }) => target.buildingId) ? places : [...places, ...floors];
  } else if (view.kind === "floors") {
    focus = places.filter(({ target }) => target.buildingId !== undefined && target.buildingId === building?.id);
    if (focus.length === 0) focus = floors;
  } else if (view.kind === "residences") {
    const homes = new Set(residencesForView(config, index, view.floorId).map((residence) => residence.id));
    open = parts(({ residenceId }) => residenceId !== undefined && homes.has(residenceId));
    focus = floors.filter(({ target }) => target.floorId === view.floorId);
    if (focus.length === 0) focus = open;
  }

  return {
    src: asset.src,
    focus: focus.map(({ node }) => node),
    regions: open.map(({ node, target }) => ({
      node,
      hotspot: {
        id: `model:${node}`,
        ...describeTarget(target, index),
        position: { x: 0.5, y: 0.5 },
        target,
        confidence: "verified",
      },
    })),
  };
}

export function mediaForView(
  view: View,
  config: ShowroomConfig,
  index: ShowroomIndex,
): SceneMedia | null {
  const assetOf = (id: string | undefined) => (id ? index.assets.get(id) : undefined);
  const entry = index.scenes.get(config.entrySceneId);
  const toMedia = (
    asset: MediaAsset | undefined,
    hotspots: Hotspot[] = [],
    extra: { scene?: Scene; model?: ModelMedia } = {},
  ): SceneMedia | null => {
    const panorama = assetOf(extra.scene?.panoramaAssetId);
    if (!asset && !panorama && !extra.model) {
      return null;
    }
    const cinematic = extra.scene?.cinematicApproved ? assetOf(extra.scene.cinematicVideoAssetId) : undefined;
    return {
      src: asset?.src ?? "",
      alt: asset?.alt ?? panorama?.alt ?? config.branding.displayName,
      focalPoint: asset?.focalPoint,
      hotspots,
      panorama: panorama && {
        src: imageUrl(panorama.src, "panorama"),
        start: panorama.focalPoint,
        hotspots: extra.scene?.panoramaHotspots ?? [],
      },
      model: extra.model,
      cinematic: cinematic?.kind === "cinematic_video" ? { src: cinematic.src } : undefined,
    };
  };

  switch (view.kind) {
    case "exterior": {
      const explorer = buildingScene(config, undefined);
      const sharesPicture = entry?.mediaAssetId === explorer?.mediaAssetId;
      return toMedia(
        assetOf(entry?.mediaAssetId),
        [...verified(entry?.hotspots), ...(sharesPicture && entry !== explorer ? verified(explorer?.hotspots, "floor") : [])],
        { scene: entry, model: modelForView(view, config, index) },
      );
    }
    case "floors": {
      const scene = buildingScene(config, view.buildingId);
      return toMedia(assetOf(scene?.mediaAssetId ?? entry?.mediaAssetId), verified(scene?.hotspots, "floor"), {
        model: modelForView(view, config, index),
      });
    }
    case "residences": {
      const scene = buildingScene(config, index.floors.get(view.floorId ?? "")?.buildingId);
      const media = toMedia(
        assetOf(scene?.mediaAssetId ?? entry?.mediaAssetId),
        verified(scene?.hotspots, "residence").filter(
          (hotspot) => residencesForView(config, index, view.floorId).some((residence) => residence.id === hotspot.target.residenceId),
        ),
        { model: modelForView(view, config, index) },
      );
      const floor = verified(scene?.hotspots, "floor").find((hotspot) => hotspot.target.floorId === view.floorId);
      return media && { ...media, focus: floor?.polygon };
    }
    case "plan": {
      const plan = view.planId ? index.floorPlans.get(view.planId) : undefined;
      return toMedia(
        assetOf(plan?.assetId),
        plan ? index.scenes.get(plan.sceneId)?.hotspots : [],
      );
    }
    case "room": {
      const room = index.rooms.get(view.roomId);
      const scene = room ? index.scenes.get(room.sceneId) : undefined;
      return toMedia(assetOf(scene?.mediaAssetId ?? room?.galleryAssetIds[0]), scene?.hotspots, { scene });
    }
    case "amenities": {
      const amenity = index.amenities.get(view.amenityId);
      const scene = index.scenes.get(amenity?.sceneId ?? "");
      return (
        toMedia(assetOf(amenity?.assetId ?? scene?.mediaAssetId), scene?.hotspots, { scene }) ?? toMedia(assetOf(entry?.mediaAssetId))
      );
    }
    case "gallery": {
      const scene = index.scenes.get(view.sceneId);
      return toMedia(assetOf(scene?.mediaAssetId), scene?.hotspots, { scene });
    }
  }
}

/** Images one step away from this view, so they can be fetched before a buyer asks for them. */
export function upcomingImages(view: View, config: ShowroomConfig, index: ShowroomIndex): string[] {
  const next: (View | null)[] = [];
  const add = (residence: Residence | undefined) => {
    if (residence) next.push(residenceView(residence));
  };
  switch (view.kind) {
    case "exterior":
      next.push(residenceEntryView(config));
      (index.scenes.get(config.entrySceneId)?.hotspots ?? []).forEach((hotspot) =>
        next.push(targetView(hotspot.target, config, index)),
      );
      break;
    case "floors":
      floorsOf(config, view.buildingId).forEach((floor) => add(index.residences.get(floor.residenceIds[0] ?? "")));
      break;
    case "residences":
      residencesForView(config, index, view.floorId).slice(0, 6).forEach(add);
      break;
    case "plan":
    case "room": {
      const residence = index.residences.get(view.residenceId);
      residence?.roomIds.forEach((roomId) => next.push({ kind: "room", residenceId: residence.id, roomId }));
      break;
    }
    case "amenities":
      config.amenities.forEach((amenity) => next.push({ kind: "amenities", amenityId: amenity.id }));
      break;
    case "gallery": {
      const scenes = galleryScenes(config);
      const position = scenes.findIndex((scene) => scene.id === view.sceneId);
      const following = scenes[position + 1];
      if (following) next.push({ kind: "gallery", sceneId: following.id });
      break;
    }
  }
  const sources = next.flatMap((entry) => (entry ? (mediaForView(entry, config, index)?.src || []) : []));
  return [...new Set(sources)];
}
