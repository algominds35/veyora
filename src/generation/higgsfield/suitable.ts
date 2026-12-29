import type { MediaAsset } from "@/engine/schema";

const ARCHITECTURAL = new Set(["exterior", "facade", "aerial", "interior", "amenity"]);

export type CinematicKind = "exterior_flyover" | "interior_move" | "room_reveal";

export type SuitableImage = {
  assetId: string;
  kind: CinematicKind;
  src: string;
};

export function cinematicKindFor(asset: Pick<MediaAsset, "kind">): CinematicKind | null {
  if (asset.kind === "exterior" || asset.kind === "facade" || asset.kind === "aerial") return "exterior_flyover";
  if (asset.kind === "interior") return "interior_move";
  if (asset.kind === "amenity") return "room_reveal";
  return null;
}

/** Architectural stills that can start a film. Plans, logos, panoramas and models are left out. */
export function suitableArchitecturalImages(assets: MediaAsset[]): SuitableImage[] {
  return assets.flatMap((asset) => {
    if (!ARCHITECTURAL.has(asset.kind)) return [];
    const kind = cinematicKindFor(asset);
    return kind ? [{ assetId: asset.id, kind, src: asset.src }] : [];
  });
}

export function promptFor(kind: CinematicKind): string {
  if (kind === "exterior_flyover") {
    return "Slow cinematic camera move across the building exterior, natural daylight, no people added, keep the architecture unchanged.";
  }
  if (kind === "interior_move") {
    return "Slow cinematic camera move through the room, natural light, no people added, keep the architecture and furnishings unchanged.";
  }
  return "Slow cinematic reveal of the room from the doorway, natural light, no people added, keep the architecture unchanged.";
}
