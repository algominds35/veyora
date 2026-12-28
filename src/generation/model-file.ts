import type { HotspotTarget } from "@/engine/schema";
import type { PropertyModel } from "./model";
import { unitKey } from "./rules/residences";
import type { StructureBuilding } from "./structure";
import { squash } from "./vocabulary";

const MAX_NODES = 4000;
/** Compression and materials the showroom's viewer can read. Anything else required stops the file from opening. */
const READABLE = new Set([
  "KHR_draco_mesh_compression",
  "EXT_meshopt_compression",
  "KHR_mesh_quantization",
  "KHR_texture_transform",
  "KHR_lights_punctual",
  "EXT_texture_webp",
  "EXT_texture_avif",
  "EXT_mesh_gpu_instancing",
]);

type GltfDocument = {
  nodes?: { name?: string }[];
  buffers?: { uri?: string }[];
  images?: { uri?: string }[];
  extensionsRequired?: string[];
};

export type ModelReading = { nodes: string[] } | { problem: string };

/** Reads what the parts of a GLB or glTF file are called, without loading its geometry. */
export function readModelFile(bytes: Uint8Array): ModelReading {
  let document: GltfDocument;
  try {
    const binary = new TextDecoder().decode(bytes.subarray(0, 4)) === "glTF";
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const json = binary ? bytes.subarray(20, 20 + view.getUint32(12, true)) : bytes;
    document = JSON.parse(new TextDecoder().decode(json)) as GltfDocument;
  } catch {
    return { problem: "The file may be damaged. Export it again as GLB to include it." };
  }
  const external = [...(document.buffers ?? []), ...(document.images ?? [])].some(
    ({ uri }) => uri !== undefined && !uri.startsWith("data:"),
  );
  if (external) {
    return { problem: "It refers to other files that were not uploaded. Export it as one GLB file to include it." };
  }
  const unreadable = (document.extensionsRequired ?? []).filter(
    (name) => !READABLE.has(name) && !name.startsWith("KHR_materials_"),
  );
  if (unreadable.length > 0) {
    return { problem: `It needs ${unreadable.join(", ")}, which the viewer cannot read. Export it as a standard GLB file.` };
  }
  const names = (document.nodes ?? []).flatMap(({ name }) => (name?.trim() ? [name] : []));
  return { nodes: [...new Set(names)].slice(0, MAX_NODES) };
}

const words = (text: string) => squash(text.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[^\p{L}\p{N}]+/gu, " ")).toLowerCase();

function levelOf(name: string): number | null {
  if (/^(?:ground (?:floor|level)|(?:floor|level) (?:g|ground))$/.test(name)) {
    return 0;
  }
  const match = name.match(/^(?:level|floor|storey|story|l) ?0*(\d{1,3})$/) ?? name.match(/^0*(\d{1,3})(?:st|nd|rd|th)? (?:floor|level|storey)$/);
  return match ? Number(match[1]) : null;
}

/**
 * Ties parts of a model to what they are. A part has to be named exactly after a building, floor,
 * residence or amenity; anything less certain is left as plain geometry.
 */
export function matchParts(
  nodes: string[],
  buildings: StructureBuilding[],
  { residences, amenities }: Pick<PropertyModel, "residences" | "amenities">,
): { node: string; target: HotspotTarget }[] {
  const taken = new Set<string>();
  return nodes.flatMap((node) => {
    const target = targetOf(words(node), buildings, { residences, amenities });
    const key = JSON.stringify(target);
    if (!target || taken.has(key)) {
      return [];
    }
    taken.add(key);
    return [{ node, target }];
  });
}

function targetOf(
  name: string,
  buildings: StructureBuilding[],
  { residences, amenities }: Pick<PropertyModel, "residences" | "amenities">,
): HotspotTarget | null {
  const amenity = amenities.find((entry) => words(entry.name) === name);
  if (amenity) return { amenityId: amenity.id };
  const building = buildings.find((entry) => words(entry.name) === name);
  if (building) return { buildingId: building.id };
  if (buildings.length === 1 && /^(?:main )?(?:building|tower)$/.test(name)) return { buildingId: buildings[0]!.id };

  const owner = buildings.find((entry) => name.startsWith(`${words(entry.name)} `));
  const rest = owner ? name.slice(words(owner.name).length + 1) : name;
  const within = owner ? [owner] : buildings;

  const level = levelOf(rest);
  if (level !== null) {
    const floors = within.flatMap((entry) => entry.floors.filter((floor) => floor.level === level));
    return floors.length === 1 ? { floorId: floors[0]!.id } : null;
  }
  const inside = new Set(within.flatMap((entry) => entry.residenceIds));
  const unit = unitKey(rest.replace(/^(?:residence|apartment|apt|unit|flat|villa|house|home|plot)\b/, ""));
  const homes = residences.filter(
    (residence) =>
      inside.has(residence.id) &&
      (words(residence.name) === rest || (/\d/.test(unit) && unitKey(residence.unitNumber) === unit)),
  );
  return homes.length === 1 ? { residenceId: homes[0]!.id } : null;
}
