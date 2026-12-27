import type { ShowroomConfig } from "./schema";

export type ShowroomIndex = {
  assets: Map<string, ShowroomConfig["assets"][number]>;
  scenes: Map<string, ShowroomConfig["scenes"][number]>;
  floors: Map<string, ShowroomConfig["floors"][number]>;
  residences: Map<string, ShowroomConfig["residences"][number]>;
  rooms: Map<string, ShowroomConfig["rooms"][number]>;
  floorPlans: Map<string, ShowroomConfig["floorPlans"][number]>;
  amenities: Map<string, ShowroomConfig["amenities"][number]>;
  buildings: Map<string, ShowroomConfig["buildings"][number]>;
};

export function indexShowroom(config: ShowroomConfig): ShowroomIndex {
  return {
    assets: new Map(config.assets.map((item) => [item.id, item])),
    scenes: new Map(config.scenes.map((item) => [item.id, item])),
    floors: new Map(config.floors.map((item) => [item.id, item])),
    residences: new Map(config.residences.map((item) => [item.id, item])),
    rooms: new Map(config.rooms.map((item) => [item.id, item])),
    floorPlans: new Map(config.floorPlans.map((item) => [item.id, item])),
    amenities: new Map(config.amenities.map((item) => [item.id, item])),
    buildings: new Map(config.buildings.map((item) => [item.id, item])),
  };
}
