import { showroomConfigSchema, type HotspotTarget, type ShowroomConfig } from "./schema";

export class ShowroomConfigError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid showroom configuration: ${issues.join("; ")}`);
    this.name = "ShowroomConfigError";
    this.issues = issues;
  }
}

export function parseShowroomConfig(input: unknown): ShowroomConfig {
  const result = showroomConfigSchema.safeParse(input);
  if (!result.success) {
    throw new ShowroomConfigError(
      result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    );
  }

  const issues = findReferenceIssues(result.data);
  if (issues.length > 0) {
    throw new ShowroomConfigError(issues);
  }
  return result.data;
}

function findReferenceIssues(config: ShowroomConfig): string[] {
  const issues: string[] = [];

  const collect = (kind: string, items: Array<{ id: string }>): Set<string> => {
    const ids = new Set<string>();
    for (const item of items) {
      if (ids.has(item.id)) {
        issues.push(`duplicate ${kind} id ${item.id}`);
      }
      ids.add(item.id);
    }
    return ids;
  };

  const ids = {
    asset: collect("asset", config.assets),
    building: collect("building", config.buildings),
    floor: collect("floor", config.floors),
    residence: collect("residence", config.residences),
    room: collect("room", config.rooms),
    "floor plan": collect("floor plan", config.floorPlans),
    amenity: collect("amenity", config.amenities),
    scene: collect("scene", config.scenes),
  };

  const check = (owner: string, kind: keyof typeof ids, id: string | undefined): void => {
    if (id !== undefined && !ids[kind].has(id)) {
      issues.push(`${owner} references missing ${kind} ${id}`);
    }
  };

  check("showroom entry", "scene", config.entrySceneId);
  check("branding logo", "asset", config.branding.logoAssetId);

  for (const building of config.buildings) {
    building.floorIds.forEach((id) => check(`building ${building.id}`, "floor", id));
  }

  for (const floor of config.floors) {
    check(`floor ${floor.id}`, "building", floor.buildingId);
    floor.residenceIds.forEach((id) => check(`floor ${floor.id}`, "residence", id));
  }

  for (const residence of config.residences) {
    const owner = `residence ${residence.id}`;
    check(owner, "building", residence.buildingId);
    check(owner, "floor", residence.floorId);
    residence.floorPlanIds.forEach((id) => check(owner, "floor plan", id));
    residence.roomIds.forEach((id) => check(owner, "room", id));
  }

  for (const room of config.rooms) {
    const owner = `room ${room.id}`;
    check(owner, "residence", room.residenceId);
    check(owner, "scene", room.sceneId);
    room.galleryAssetIds.forEach((id) => check(owner, "asset", id));
  }

  for (const plan of config.floorPlans) {
    const owner = `floor plan ${plan.id}`;
    check(owner, "residence", plan.residenceId);
    check(owner, "asset", plan.assetId);
    check(owner, "scene", plan.sceneId);
  }

  for (const amenity of config.amenities) {
    check(`amenity ${amenity.id}`, "scene", amenity.sceneId);
    check(`amenity ${amenity.id}`, "asset", amenity.assetId);
  }

  const checkTarget = (owner: string, target: HotspotTarget): void => {
    check(owner, "scene", target.sceneId);
    check(owner, "building", target.buildingId);
    check(owner, "floor", target.floorId);
    check(owner, "residence", target.residenceId);
    check(owner, "room", target.roomId);
    check(owner, "amenity", target.amenityId);
  };

  for (const scene of config.scenes) {
    const owner = `scene ${scene.id}`;
    check(owner, "asset", scene.mediaAssetId);
    check(owner, "asset", scene.panoramaAssetId);
    check(owner, "asset", scene.cinematicVideoAssetId);
    check(owner, "asset", scene.model?.assetId);
    scene.model?.nodes.forEach(({ node, target }) => checkTarget(`model part ${node}`, target));
    check(owner, "floor plan", scene.floorPlanId);
    check(owner, "building", scene.buildingId);
    check(owner, "floor", scene.floorId);
    check(owner, "residence", scene.residenceId);
    check(owner, "room", scene.roomId);
    check(owner, "amenity", scene.amenityId);
    [...scene.hotspots, ...(scene.panoramaHotspots ?? [])].forEach((hotspot) => checkTarget(`hotspot ${hotspot.id}`, hotspot.target));
  }

  return issues;
}
