import { showroomConfigSchema, type ShowroomConfig } from "./schema";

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

  assertReferentialIntegrity(result.data);
  return result.data;
}

function assertReferentialIntegrity(config: ShowroomConfig): void {
  const assetIds = new Set(config.assets.map((asset) => asset.id));
  const sceneIds = new Set(config.scenes.map((scene) => scene.id));
  const floorIds = new Set(config.floors.map((floor) => floor.id));
  const residenceIds = new Set(config.residences.map((residence) => residence.id));
  const roomIds = new Set(config.rooms.map((room) => room.id));
  const planIds = new Set(config.floorPlans.map((plan) => plan.id));
  const amenityIds = new Set(config.amenities.map((amenity) => amenity.id));
  const issues: string[] = [];

  if (!sceneIds.has(config.entrySceneId)) {
    issues.push(`entrySceneId ${config.entrySceneId} is missing`);
  }

  for (const scene of config.scenes) {
    if (scene.mediaAssetId && !assetIds.has(scene.mediaAssetId)) {
      issues.push(`scene ${scene.id} references missing asset ${scene.mediaAssetId}`);
    }
    if (scene.floorPlanId && !planIds.has(scene.floorPlanId)) {
      issues.push(`scene ${scene.id} references missing floor plan ${scene.floorPlanId}`);
    }
    for (const hotspot of scene.hotspots) {
      if (hotspot.target.sceneId && !sceneIds.has(hotspot.target.sceneId)) {
        issues.push(`hotspot ${hotspot.id} references missing scene`);
      }
      if (hotspot.target.floorId && !floorIds.has(hotspot.target.floorId)) {
        issues.push(`hotspot ${hotspot.id} references missing floor`);
      }
      if (hotspot.target.residenceId && !residenceIds.has(hotspot.target.residenceId)) {
        issues.push(`hotspot ${hotspot.id} references missing residence`);
      }
      if (hotspot.target.roomId && !roomIds.has(hotspot.target.roomId)) {
        issues.push(`hotspot ${hotspot.id} references missing room`);
      }
      if (hotspot.target.amenityId && !amenityIds.has(hotspot.target.amenityId)) {
        issues.push(`hotspot ${hotspot.id} references missing amenity`);
      }
    }
  }

  for (const residence of config.residences) {
    for (const planId of residence.floorPlanIds) {
      if (!planIds.has(planId)) {
        issues.push(`residence ${residence.id} references missing floor plan ${planId}`);
      }
    }
    for (const roomId of residence.roomIds) {
      if (!roomIds.has(roomId)) {
        issues.push(`residence ${residence.id} references missing room ${roomId}`);
      }
    }
  }

  if (issues.length > 0) {
    throw new ShowroomConfigError(issues);
  }
}
