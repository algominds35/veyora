import type { ShowroomConfig } from "@/engine/schema";
import type {
  BuildingRecord,
  FloorPlanRecord,
  FloorRecord,
  HotspotRecord,
  ResidenceRecord,
  RoomRecord,
  SceneRecord,
  StoreSnapshot,
} from "@/domain/project";

export function clearDevelopmentStructure(snapshot: StoreSnapshot, developmentId: string): void {
  snapshot.buildings = snapshot.buildings.filter((row) => row.developmentId !== developmentId);
  snapshot.floors = snapshot.floors.filter((row) => row.developmentId !== developmentId);
  snapshot.residences = snapshot.residences.filter((row) => row.developmentId !== developmentId);
  snapshot.rooms = snapshot.rooms.filter((row) => row.developmentId !== developmentId);
  snapshot.floorPlans = snapshot.floorPlans.filter((row) => row.developmentId !== developmentId);
  snapshot.scenes = snapshot.scenes.filter((row) => row.developmentId !== developmentId);
  snapshot.hotspots = snapshot.hotspots.filter((row) => row.developmentId !== developmentId);
}

export function writeDevelopmentStructure(
  snapshot: StoreSnapshot,
  organizationId: string,
  developmentId: string,
  config: ShowroomConfig,
): void {
  clearDevelopmentStructure(snapshot, developmentId);

  const buildings: BuildingRecord[] = config.buildings.map((building) => ({
    id: building.id,
    organizationId,
    developmentId,
    name: building.name,
  }));
  const floors: FloorRecord[] = config.floors.map((floor) => ({
    id: floor.id,
    organizationId,
    developmentId,
    buildingId: floor.buildingId,
    level: floor.level,
    label: floor.label,
  }));
  const residences: ResidenceRecord[] = config.residences.map((residence) => ({
    id: residence.id,
    organizationId,
    developmentId,
    buildingId: residence.buildingId ?? null,
    floorId: residence.floorId ?? null,
    unitNumber: residence.unitNumber,
    availability: residence.availability ?? null,
    price: residence.price ?? null,
    currency: residence.currency ?? null,
  }));
  const rooms: RoomRecord[] = config.rooms.map((room) => ({
    id: room.id,
    organizationId,
    developmentId,
    residenceId: room.residenceId,
    name: room.name,
    kind: room.kind,
  }));
  const floorPlans: FloorPlanRecord[] = config.floorPlans.map((plan) => ({
    id: plan.id,
    organizationId,
    developmentId,
    residenceId: plan.residenceId,
    assetId: plan.assetId,
    levelLabel: plan.levelLabel,
  }));
  const scenes: SceneRecord[] = config.scenes.map((scene) => ({
    id: scene.id,
    organizationId,
    developmentId,
    sceneType: scene.type,
    visualizationMode: scene.visualizationMode,
    mediaAssetId: scene.mediaAssetId ?? null,
    payload: { title: scene.title, summary: scene.summary ?? null },
  }));
  const hotspots: HotspotRecord[] = config.scenes.flatMap((scene) =>
    scene.hotspots.map((hotspot) => ({
      id: hotspot.id,
      organizationId,
      developmentId,
      sceneId: scene.id,
      label: hotspot.label,
      x: hotspot.position.x,
      y: hotspot.position.y,
      polygon: hotspot.polygon ?? null,
      target: hotspot.target,
    })),
  );

  snapshot.buildings.push(...buildings);
  snapshot.floors.push(...floors);
  snapshot.residences.push(...residences);
  snapshot.rooms.push(...rooms);
  snapshot.floorPlans.push(...floorPlans);
  snapshot.scenes.push(...scenes);
  snapshot.hotspots.push(...hotspots);
}
