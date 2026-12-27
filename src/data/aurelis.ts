import { parseShowroomConfig } from "@/engine/parse";
import type { Availability, Residence, Room, Scene, ShowroomConfig } from "@/engine/schema";

const FICTIONAL_NOTICE =
  "Aurelis Residences is a fictional demonstration development. Specifications, prices, availability, and imagery are invented for product demonstration and do not describe a real property.";

type UnitSeed = {
  id: string;
  floorId: string;
  unitNumber: string;
  name: string;
  availability: Availability;
  price: number;
  bedrooms: number;
  bathrooms: number;
  interiorSqm: number;
  exteriorSqm: number;
};

const typicalUnits: UnitSeed[] = [
  { id: "res-10a", floorId: "floor-10", unitNumber: "10A", name: "Residence 10A", availability: "available", price: 1850000, bedrooms: 3, bathrooms: 3, interiorSqm: 168, exteriorSqm: 24 },
  { id: "res-10b", floorId: "floor-10", unitNumber: "10B", name: "Residence 10B", availability: "reserved", price: 1720000, bedrooms: 3, bathrooms: 3, interiorSqm: 162, exteriorSqm: 22 },
  { id: "res-11a", floorId: "floor-11", unitNumber: "11A", name: "Residence 11A", availability: "available", price: 1920000, bedrooms: 3, bathrooms: 3, interiorSqm: 168, exteriorSqm: 24 },
  { id: "res-11b", floorId: "floor-11", unitNumber: "11B", name: "Residence 11B", availability: "sold", price: 1780000, bedrooms: 3, bathrooms: 3, interiorSqm: 162, exteriorSqm: 22 },
  { id: "res-12a", floorId: "floor-12", unitNumber: "12A", name: "Residence 12A", availability: "available", price: 2050000, bedrooms: 3, bathrooms: 3, interiorSqm: 174, exteriorSqm: 26 },
  { id: "res-12b", floorId: "floor-12", unitNumber: "12B", name: "Residence 12B", availability: "coming_soon", price: 1980000, bedrooms: 3, bathrooms: 3, interiorSqm: 170, exteriorSqm: 24 },
];

function typicalRooms(residenceId: string): Room[] {
  return [
    { id: `${residenceId}-living`, residenceId, name: "Living room", kind: "living", areaSqm: 42, sceneId: `${residenceId}-scene-living`, galleryAssetIds: ["asset-living"] },
    { id: `${residenceId}-kitchen`, residenceId, name: "Kitchen", kind: "kitchen", areaSqm: 28, sceneId: `${residenceId}-scene-kitchen`, galleryAssetIds: ["asset-kitchen"] },
    { id: `${residenceId}-primary`, residenceId, name: "Primary bedroom", kind: "primary_bedroom", areaSqm: 26, sceneId: `${residenceId}-scene-primary`, galleryAssetIds: ["asset-bedroom"] },
    { id: `${residenceId}-terrace`, residenceId, name: "Terrace", kind: "terrace", areaSqm: 24, sceneId: `${residenceId}-scene-terrace`, galleryAssetIds: ["asset-terrace"] },
  ];
}

function typicalRoomScenes(residenceId: string): Scene[] {
  return [
    { id: `${residenceId}-scene-living`, type: "room", title: "Living room", mediaAssetId: "asset-living", residenceId, roomId: `${residenceId}-living`, hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: `${residenceId}-scene-kitchen`, type: "room", title: "Kitchen", mediaAssetId: "asset-kitchen", residenceId, roomId: `${residenceId}-kitchen`, hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: `${residenceId}-scene-primary`, type: "room", title: "Primary bedroom", mediaAssetId: "asset-bedroom", residenceId, roomId: `${residenceId}-primary`, hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: `${residenceId}-scene-terrace`, type: "room", title: "Terrace", mediaAssetId: "asset-terrace", residenceId, roomId: `${residenceId}-terrace`, hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
  ];
}

function typicalPlanScene(residenceId: string): Scene {
  return {
    id: `${residenceId}-scene-plan`,
    type: "floor_plan",
    title: "Floor plan",
    floorPlanId: `${residenceId}-plan`,
    mediaAssetId: "asset-plan-typical",
    residenceId,
    visualizationMode: "image_cinematic",
    transition: { type: "crossfade", durationMs: 650 },
    hotspots: [
      { id: `${residenceId}-hs-living`, label: "Living room", kind: "room", position: { x: 0.32, y: 0.78 }, target: { roomId: `${residenceId}-living`, sceneId: `${residenceId}-scene-living` }, confidence: "verified" },
      { id: `${residenceId}-hs-kitchen`, label: "Kitchen", kind: "room", position: { x: 0.68, y: 0.52 }, target: { roomId: `${residenceId}-kitchen`, sceneId: `${residenceId}-scene-kitchen` }, confidence: "verified" },
      { id: `${residenceId}-hs-primary`, label: "Primary bedroom", kind: "room", position: { x: 0.24, y: 0.24 }, target: { roomId: `${residenceId}-primary`, sceneId: `${residenceId}-scene-primary` }, confidence: "verified" },
      { id: `${residenceId}-hs-terrace`, label: "Terrace", kind: "room", position: { x: 0.76, y: 0.78 }, target: { roomId: `${residenceId}-terrace`, sceneId: `${residenceId}-scene-terrace` }, confidence: "verified" },
    ],
  };
}

function typicalResidence(unit: UnitSeed): Residence {
  return {
    id: unit.id,
    buildingId: "bldg-aurelis",
    floorId: unit.floorId,
    unitNumber: unit.unitNumber,
    name: unit.name,
    typeLabel: "Harbour residence",
    bedrooms: unit.bedrooms,
    bathrooms: unit.bathrooms,
    interiorSqm: unit.interiorSqm,
    exteriorSqm: unit.exteriorSqm,
    price: unit.price,
    currency: "EUR",
    availability: unit.availability,
    floorPlanIds: [`${unit.id}-plan`],
    roomIds: [`${unit.id}-living`, `${unit.id}-kitchen`, `${unit.id}-primary`, `${unit.id}-terrace`],
    isDuplex: false,
  };
}

const penthouseRooms: Room[] = [
  { id: "res-pha-living", residenceId: "res-pha", name: "Living room", kind: "living", areaSqm: 78, sceneId: "res-pha-scene-living", galleryAssetIds: ["asset-penthouse-living"] },
  { id: "res-pha-kitchen", residenceId: "res-pha", name: "Kitchen", kind: "kitchen", areaSqm: 32, sceneId: "res-pha-scene-kitchen", galleryAssetIds: ["asset-kitchen"] },
  { id: "res-pha-primary", residenceId: "res-pha", name: "Primary bedroom", kind: "primary_bedroom", areaSqm: 36, sceneId: "res-pha-scene-primary", galleryAssetIds: ["asset-bedroom"] },
  { id: "res-pha-terrace", residenceId: "res-pha", name: "Terrace", kind: "terrace", areaSqm: 64, sceneId: "res-pha-scene-terrace", galleryAssetIds: ["asset-terrace"] },
  { id: "res-pha-gallery", residenceId: "res-pha", name: "Upper gallery", kind: "gallery", areaSqm: 28, sceneId: "res-pha-scene-gallery", galleryAssetIds: ["asset-penthouse-gallery"] },
];

const rawAurelis: ShowroomConfig = {
  schemaVersion: 1,
  organizationId: "org-veyora-demo",
  developmentId: "dev-aurelis-residences",
  slug: "aurelis-residences",
  publicationStatus: "preview",
  templateId: "riviera",
  branding: {
    displayName: "Aurelis Residences",
    wordmark: "AURELIS",
    accent: "#8c4a32",
    ink: "#1d1914",
    paper: "#f3eee4",
  },
  contact: {
    email: "viewings@aurelis.example",
    phone: "+00 000 000 000",
    address: "Harbour Quay, Port Aurelia — fictional location",
  },
  specs: {
    locationLabel: "Port Aurelia harbour — fictional",
    residenceCount: 7,
    buildingCount: 1,
    completionLabel: "Fictional completion 2028",
    fictionalNotice: FICTIONAL_NOTICE,
  },
  description:
    "A fictional limestone residence on a quiet harbour quay. Explore floors, plans, and rooms in this demonstration showroom.",
  assets: [
    { id: "asset-exterior", kind: "exterior", src: "/demo/aurelis/exterior-hero.jpg", alt: "Fictional limestone residence on a harbour quay", width: 1376, height: 768 },
    { id: "asset-facade", kind: "facade", src: "/demo/aurelis/facade-floors.jpg", alt: "Fictional facade with stacked loggias", width: 1376, height: 768 },
    { id: "asset-living", kind: "interior", src: "/demo/aurelis/living.jpg", alt: "Fictional living room with harbour terrace", width: 1376, height: 768 },
    { id: "asset-kitchen", kind: "interior", src: "/demo/aurelis/kitchen.jpg", alt: "Fictional kitchen and dining room", width: 1376, height: 768 },
    { id: "asset-bedroom", kind: "interior", src: "/demo/aurelis/bedroom.jpg", alt: "Fictional primary bedroom", width: 1376, height: 768 },
    { id: "asset-terrace", kind: "interior", src: "/demo/aurelis/terrace.jpg", alt: "Fictional private terrace", width: 1376, height: 768 },
    { id: "asset-penthouse-living", kind: "interior", src: "/demo/aurelis/penthouse-living.jpg", alt: "Fictional duplex penthouse living room", width: 1376, height: 768 },
    { id: "asset-penthouse-gallery", kind: "interior", src: "/demo/aurelis/penthouse-gallery.jpg", alt: "Fictional penthouse upper gallery", width: 1376, height: 768 },
    { id: "asset-plan-typical", kind: "floor_plan", src: "/demo/aurelis/plan-typical.svg", alt: "Fictional typical residence floor plan", width: 1200, height: 900 },
    { id: "asset-plan-ph-lower", kind: "floor_plan", src: "/demo/aurelis/plan-penthouse-lower.svg", alt: "Fictional penthouse lower floor plan", width: 1200, height: 900 },
    { id: "asset-plan-ph-upper", kind: "floor_plan", src: "/demo/aurelis/plan-penthouse-upper.svg", alt: "Fictional penthouse upper floor plan", width: 1200, height: 900 },
    { id: "asset-pool", kind: "amenity", src: "/demo/aurelis/pool.jpg", alt: "Fictional residents pool", width: 1376, height: 768 },
    { id: "asset-lounge", kind: "amenity", src: "/demo/aurelis/lounge.jpg", alt: "Fictional residents lounge", width: 1376, height: 768 },
    { id: "asset-lobby", kind: "amenity", src: "/demo/aurelis/lobby.jpg", alt: "Fictional arrival lobby", width: 1376, height: 768 },
    { id: "asset-gym", kind: "amenity", src: "/demo/aurelis/gym.jpg", alt: "Fictional residents gym", width: 1376, height: 768 },
    { id: "asset-spa", kind: "amenity", src: "/demo/aurelis/spa.jpg", alt: "Fictional spa room", width: 1376, height: 768 },
    { id: "asset-rooftop", kind: "amenity", src: "/demo/aurelis/rooftop.jpg", alt: "Fictional rooftop terrace", width: 1376, height: 768 },
  ],
  buildings: [{ id: "bldg-aurelis", name: "Aurelis House", floorIds: ["floor-10", "floor-11", "floor-12", "floor-14"] }],
  floors: [
    { id: "floor-10", buildingId: "bldg-aurelis", level: 10, label: "Level 10", residenceIds: ["res-10a", "res-10b"] },
    { id: "floor-11", buildingId: "bldg-aurelis", level: 11, label: "Level 11", residenceIds: ["res-11a", "res-11b"] },
    { id: "floor-12", buildingId: "bldg-aurelis", level: 12, label: "Level 12", residenceIds: ["res-12a", "res-12b"] },
    { id: "floor-14", buildingId: "bldg-aurelis", level: 14, label: "Penthouse 14–15", residenceIds: ["res-pha"] },
  ],
  residences: [
    ...typicalUnits.map(typicalResidence),
    {
      id: "res-pha",
      buildingId: "bldg-aurelis",
      floorId: "floor-14",
      unitNumber: "PH-A",
      name: "Duplex Penthouse PH-A",
      typeLabel: "Duplex penthouse",
      bedrooms: 4,
      bathrooms: 4,
      interiorSqm: 312,
      exteriorSqm: 96,
      price: 6400000,
      currency: "EUR",
      availability: "available",
      floorPlanIds: ["res-pha-plan-lower", "res-pha-plan-upper"],
      roomIds: penthouseRooms.map((room) => room.id),
      isDuplex: true,
    },
  ],
  rooms: [...typicalUnits.flatMap((unit) => typicalRooms(unit.id)), ...penthouseRooms],
  floorPlans: [
    ...typicalUnits.map((unit) => ({
      id: `${unit.id}-plan`,
      residenceId: unit.id,
      levelLabel: "Residence plan",
      assetId: "asset-plan-typical",
      sceneId: `${unit.id}-scene-plan`,
    })),
    { id: "res-pha-plan-lower", residenceId: "res-pha", levelLabel: "Lower level", assetId: "asset-plan-ph-lower", sceneId: "res-pha-scene-plan-lower" },
    { id: "res-pha-plan-upper", residenceId: "res-pha", levelLabel: "Upper level", assetId: "asset-plan-ph-upper", sceneId: "res-pha-scene-plan-upper" },
  ],
  amenities: [
    { id: "amenity-pool", name: "Harbour pool", summary: "A still pool on the quay, reserved for residents.", sceneId: "scene-amenity-pool", assetId: "asset-pool" },
    { id: "amenity-lounge", name: "Residents lounge", summary: "A quiet room for reading and harbour light.", sceneId: "scene-amenity-lounge", assetId: "asset-lounge" },
    { id: "amenity-lobby", name: "Arrival lobby", summary: "A limestone hall opening to the quay.", sceneId: "scene-amenity-lobby", assetId: "asset-lobby" },
    { id: "amenity-gym", name: "Gym", summary: "A small training room with harbour windows.", sceneId: "scene-amenity-gym", assetId: "asset-gym" },
    { id: "amenity-spa", name: "Spa", summary: "A travertine plunge room for residents.", sceneId: "scene-amenity-spa", assetId: "asset-spa" },
    { id: "amenity-rooftop", name: "Rooftop terrace", summary: "An open terrace above the harbour.", sceneId: "scene-amenity-rooftop", assetId: "asset-rooftop" },
  ],
  scenes: [
    {
      id: "scene-exterior",
      type: "exterior",
      title: "Aurelis Residences",
      summary: "Fictional harbour residence",
      mediaAssetId: "asset-exterior",
      buildingId: "bldg-aurelis",
      visualizationMode: "image_cinematic",
      transition: { type: "zoom", durationMs: 900 },
      hotspots: [
        { id: "hs-explore-floors", label: "Explore floors", kind: "navigation", position: { x: 0.74, y: 0.42 }, target: { sceneId: "scene-floors" }, confidence: "verified" },
      ],
    },
    {
      id: "scene-floors",
      type: "floor_explorer",
      title: "Select a floor",
      mediaAssetId: "asset-facade",
      buildingId: "bldg-aurelis",
      visualizationMode: "image_cinematic",
      transition: { type: "crossfade", durationMs: 800 },
      hotspots: [
        { id: "hs-floor-14", label: "Penthouse 14–15", kind: "floor", position: { x: 0.58, y: 0.16 }, polygon: [{ x: 0.18, y: 0.02 }, { x: 0.98, y: 0.02 }, { x: 0.98, y: 0.24 }, { x: 0.18, y: 0.24 }], target: { floorId: "floor-14", sceneId: "scene-residences" }, confidence: "suggested" },
        { id: "hs-floor-12", label: "Level 12", kind: "floor", position: { x: 0.58, y: 0.34 }, polygon: [{ x: 0.18, y: 0.24 }, { x: 0.98, y: 0.24 }, { x: 0.98, y: 0.44 }, { x: 0.18, y: 0.44 }], target: { floorId: "floor-12", sceneId: "scene-residences" }, confidence: "suggested" },
        { id: "hs-floor-11", label: "Level 11", kind: "floor", position: { x: 0.58, y: 0.54 }, polygon: [{ x: 0.18, y: 0.44 }, { x: 0.98, y: 0.44 }, { x: 0.98, y: 0.64 }, { x: 0.18, y: 0.64 }], target: { floorId: "floor-11", sceneId: "scene-residences" }, confidence: "suggested" },
        { id: "hs-floor-10", label: "Level 10", kind: "floor", position: { x: 0.58, y: 0.74 }, polygon: [{ x: 0.18, y: 0.64 }, { x: 0.98, y: 0.64 }, { x: 0.98, y: 0.86 }, { x: 0.18, y: 0.86 }], target: { floorId: "floor-10", sceneId: "scene-residences" }, confidence: "suggested" },
      ],
    },
    {
      id: "scene-residences",
      type: "residence_selector",
      title: "Select a residence",
      mediaAssetId: "asset-facade",
      visualizationMode: "image_cinematic",
      transition: { type: "crossfade", durationMs: 650 },
      hotspots: [],
    },
    ...typicalUnits.flatMap((unit) => [typicalPlanScene(unit.id), ...typicalRoomScenes(unit.id)]),
    {
      id: "res-pha-scene-plan-lower",
      type: "floor_plan",
      title: "Penthouse lower level",
      floorPlanId: "res-pha-plan-lower",
      mediaAssetId: "asset-plan-ph-lower",
      residenceId: "res-pha",
      visualizationMode: "image_cinematic",
      transition: { type: "crossfade", durationMs: 650 },
      hotspots: [
        { id: "pha-hs-living", label: "Living room", kind: "room", position: { x: 0.27, y: 0.32 }, target: { roomId: "res-pha-living", sceneId: "res-pha-scene-living" }, confidence: "verified" },
        { id: "pha-hs-kitchen", label: "Kitchen", kind: "room", position: { x: 0.6, y: 0.22 }, target: { roomId: "res-pha-kitchen", sceneId: "res-pha-scene-kitchen" }, confidence: "verified" },
        { id: "pha-hs-terrace", label: "Terrace", kind: "room", position: { x: 0.65, y: 0.72 }, target: { roomId: "res-pha-terrace", sceneId: "res-pha-scene-terrace" }, confidence: "verified" },
      ],
    },
    {
      id: "res-pha-scene-plan-upper",
      type: "floor_plan",
      title: "Penthouse upper level",
      floorPlanId: "res-pha-plan-upper",
      mediaAssetId: "asset-plan-ph-upper",
      residenceId: "res-pha",
      visualizationMode: "image_cinematic",
      transition: { type: "crossfade", durationMs: 650 },
      hotspots: [
        { id: "pha-hs-primary", label: "Primary bedroom", kind: "room", position: { x: 0.33, y: 0.32 }, target: { roomId: "res-pha-primary", sceneId: "res-pha-scene-primary" }, confidence: "verified" },
        { id: "pha-hs-gallery", label: "Upper gallery", kind: "room", position: { x: 0.76, y: 0.44 }, target: { roomId: "res-pha-gallery", sceneId: "res-pha-scene-gallery" }, confidence: "verified" },
      ],
    },
    { id: "res-pha-scene-living", type: "room", title: "Living room", mediaAssetId: "asset-penthouse-living", residenceId: "res-pha", roomId: "res-pha-living", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "res-pha-scene-kitchen", type: "room", title: "Kitchen", mediaAssetId: "asset-kitchen", residenceId: "res-pha", roomId: "res-pha-kitchen", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "res-pha-scene-primary", type: "room", title: "Primary bedroom", mediaAssetId: "asset-bedroom", residenceId: "res-pha", roomId: "res-pha-primary", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "res-pha-scene-terrace", type: "room", title: "Terrace", mediaAssetId: "asset-terrace", residenceId: "res-pha", roomId: "res-pha-terrace", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "res-pha-scene-gallery", type: "room", title: "Upper gallery", mediaAssetId: "asset-penthouse-gallery", residenceId: "res-pha", roomId: "res-pha-gallery", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "scene-amenity-pool", type: "amenity", title: "Harbour pool", mediaAssetId: "asset-pool", amenityId: "amenity-pool", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "scene-amenity-lounge", type: "amenity", title: "Residents lounge", mediaAssetId: "asset-lounge", amenityId: "amenity-lounge", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "scene-amenity-lobby", type: "amenity", title: "Arrival lobby", mediaAssetId: "asset-lobby", amenityId: "amenity-lobby", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "scene-amenity-gym", type: "amenity", title: "Gym", mediaAssetId: "asset-gym", amenityId: "amenity-gym", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "scene-amenity-spa", type: "amenity", title: "Spa", mediaAssetId: "asset-spa", amenityId: "amenity-spa", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "scene-amenity-rooftop", type: "amenity", title: "Rooftop terrace", mediaAssetId: "asset-rooftop", amenityId: "amenity-rooftop", hotspots: [], visualizationMode: "image_cinematic", transition: { type: "crossfade", durationMs: 700 } },
    { id: "scene-booking", type: "booking", title: "Book a viewing", visualizationMode: "image_cinematic", transition: { type: "cut", durationMs: 200 }, hotspots: [] },
  ],
  entrySceneId: "scene-exterior",
};

export const aurelisShowroom = parseShowroomConfig(rawAurelis);
