import type { ShowroomIndex } from "./index-config";
import type { Hotspot, MediaAsset, Point, Residence, Room, Scene, ShowroomConfig } from "./schema";

export type View =
  | { kind: "exterior" }
  | { kind: "floors" }
  | { kind: "residences"; floorId?: string }
  | { kind: "plan"; residenceId: string; planId?: string }
  | { kind: "room"; residenceId: string; roomId: string }
  | { kind: "amenities"; amenityId: string }
  | { kind: "gallery"; sceneId: string };

export type SceneMedia = {
  src: string;
  alt: string;
  hotspots: Hotspot[];
  focalPoint?: Point;
};

/** The first screen of the residence search, or null when no residences were supplied. */
export function residenceEntryView(config: ShowroomConfig): View | null {
  if (config.residences.length === 0) {
    return null;
  }
  return config.floors.some((floor) => floor.residenceIds.length > 0)
    ? { kind: "floors" }
    : { kind: "residences" };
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

/** Residences whose floor is unknown would otherwise be unreachable from the floor list. */
export function hasUnplacedResidences(config: ShowroomConfig): boolean {
  const placed = new Set(config.floors.flatMap((floor) => floor.residenceIds));
  return config.residences.some((residence) => !placed.has(residence.id));
}

export function residenceView(residence: Residence): View {
  return { kind: "plan", residenceId: residence.id, planId: residence.floorPlanIds[0] };
}

export function hotspotView(
  hotspot: Hotspot,
  config: ShowroomConfig,
  index: ShowroomIndex,
): View | null {
  const { floorId, residenceId, roomId, amenityId, sceneId } = hotspot.target;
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
  if (amenityId) {
    return { kind: "amenities", amenityId };
  }
  const scene = sceneId ? index.scenes.get(sceneId) : undefined;
  if (scene?.type === "floor_explorer" || scene?.type === "residence_selector") {
    return residenceEntryView(config);
  }
  return scene?.type === "exterior" ? { kind: "exterior" } : null;
}

/** Property images that are not tied to a particular residence or amenity. */
export function galleryScenes(config: ShowroomConfig): Scene[] {
  return config.scenes.filter((scene) => scene.type === "gallery" && scene.mediaAssetId);
}

export function roomHasImage(room: Room, index: ShowroomIndex): boolean {
  return Boolean(index.scenes.get(room.sceneId)?.mediaAssetId ?? room.galleryAssetIds[0]);
}

function explorerScene(config: ShowroomConfig): Scene | undefined {
  return config.scenes.find((scene) => scene.type === "floor_explorer");
}

function toMedia(asset: MediaAsset | undefined, hotspots: Hotspot[] = []): SceneMedia | null {
  return asset
    ? { src: asset.src, alt: asset.alt, focalPoint: asset.focalPoint, hotspots }
    : null;
}

export function mediaForView(
  view: View,
  config: ShowroomConfig,
  index: ShowroomIndex,
): SceneMedia | null {
  const assetOf = (id: string | undefined) => (id ? index.assets.get(id) : undefined);
  const entry = index.scenes.get(config.entrySceneId);

  switch (view.kind) {
    case "exterior":
      return toMedia(assetOf(entry?.mediaAssetId), entry?.hotspots);
    case "floors":
    case "residences": {
      const scene = explorerScene(config);
      const asset = assetOf(scene?.mediaAssetId);
      return asset
        ? toMedia(asset, view.kind === "floors" ? scene?.hotspots : [])
        : toMedia(assetOf(entry?.mediaAssetId));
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
      return toMedia(assetOf(scene?.mediaAssetId ?? room?.galleryAssetIds[0]));
    }
    case "amenities":
      return toMedia(
        assetOf(index.amenities.get(view.amenityId)?.assetId) ?? assetOf(entry?.mediaAssetId),
      );
    case "gallery":
      return toMedia(assetOf(index.scenes.get(view.sceneId)?.mediaAssetId));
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
      break;
    case "floors":
      config.floors.forEach((floor) => add(index.residences.get(floor.residenceIds[0] ?? "")));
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
  const sources = next.flatMap((entry) => (entry ? (mediaForView(entry, config, index)?.src ?? []) : []));
  return [...new Set(sources)];
}
