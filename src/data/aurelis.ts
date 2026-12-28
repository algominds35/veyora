import { parseShowroomConfig } from "@/engine/parse";
import type { Availability, Hotspot, Point, Residence, Room, Scene, ShowroomConfig } from "@/engine/schema";

const FICTIONAL_NOTICE = "Fictional demonstration. Invented specifications.";

/** Image coordinates in pixels, as traced on the supplied picture, stored as shares of its size. */
function traced(width: number, height: number, points: [number, number][]): Point[] {
  return points.map(([x, y]) => ({ x: x / width, y: y / height }));
}

/** Centre of the area, which stays inside rooms that are not rectangular. */
function middle(polygon: Point[]): Point {
  let area = 0;
  let x = 0;
  let y = 0;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    x += (a.x + b.x) * cross;
    y += (a.y + b.y) * cross;
  });
  return { x: x / (3 * area), y: y / (3 * area) };
}

/**
 * Underside of each balcony slab on the 1280 x 720 exterior, from the penthouse terrace down to
 * level 1: left end, left and right of the stone core, front right corner, end of the return.
 */
const SLABS = [
  { left: 134, coreLeft: 118, coreRight: 116, corner: 97, end: 115 },
  { left: 198, coreLeft: 184, coreRight: 182, corner: 165, end: 180 },
  { left: 260, coreLeft: 248, coreRight: 247, corner: 233, end: 247 },
  { left: 322, coreLeft: 313, coreRight: 312, corner: 300, end: 312 },
  { left: 385, coreLeft: 377, coreRight: 377, corner: 368, end: 378 },
  { left: 445, coreLeft: 441, coreRight: 441, corner: 435, end: 441 },
  { left: 507, coreLeft: 505, coreRight: 506, corner: 503, end: 506 },
];

const EDGE = { left: 447, coreLeft: 752, coreRight: 798, corner: 1116, end: 1128 };

type Slab = (typeof SLABS)[number];

const facade = (points: [number, number][]) => traced(1280, 720, points);

const leftOf = (above: Slab, below: Slab) =>
  facade([[EDGE.left, above.left], [EDGE.coreLeft, above.coreLeft], [EDGE.coreLeft, below.coreLeft], [EDGE.left, below.left]]);

const rightOf = (above: Slab, below: Slab) =>
  facade([
    [EDGE.coreRight, above.coreRight], [EDGE.corner, above.corner], [EDGE.end, above.end],
    [EDGE.end, below.end], [EDGE.corner, below.corner], [EDGE.coreRight, below.coreRight],
  ]);

const wholeFloor = (above: Slab, below: Slab) =>
  facade([
    [EDGE.left, above.left], [EDGE.corner, above.corner], [EDGE.end, above.end],
    [EDGE.end, below.end], [EDGE.corner, below.corner], [EDGE.left, below.left],
  ]);

const PENTHOUSE_REGION = facade([
  [448, 126], [480, 119], [480, 108], [590, 93], [590, 82], [564, 69], [564, 62], [1009, 34], [1022, 57], [1098, 69],
  [1118, 91], [1128, 100], [1128, 115], [1116, 97], [448, 134],
]);

type Unit = {
  id: string;
  level: number;
  side: "A" | "B";
  availability: Availability;
  price: number;
};

const UNITS: Unit[] = (
  [
    [6, "available", 2350000, "reserved", 2280000],
    [5, "available", 2190000, "available", 2120000],
    [4, "sold", 2060000, "available", 1990000],
    [3, "available", 1940000, "coming_soon", 1870000],
    [2, "reserved", 1830000, "available", 1760000],
    [1, "available", 1720000, "sold", 1650000],
  ] as const
).flatMap(([level, availabilityA, priceA, availabilityB, priceB]) => [
  { id: `res-${level}a`, level, side: "A" as const, availability: availabilityA, price: priceA },
  { id: `res-${level}b`, level, side: "B" as const, availability: availabilityB, price: priceB },
]);

type RoomKey =
  | "living" | "kitchen" | "dining" | "breakfast" | "gallery" | "winter" | "primary" | "bedroom-two"
  | "bedroom-three" | "guest" | "bathroom" | "second-bathroom" | "dressing" | "terrace";

type RoomSeed = {
  key: RoomKey;
  name: string;
  kind: Room["kind"];
  areaSqm: number;
  assetId: string;
  /** Doorways and views to other rooms that can be seen in the picture. */
  links?: { to: RoomKey; label: string; x: number; y: number }[];
};

const TYPICAL_ROOMS: RoomSeed[] = [
  { key: "living", name: "Living room", kind: "living", areaSqm: 42, assetId: "asset-living", links: [{ to: "terrace", label: "Terrace", x: 0.79, y: 0.48 }] },
  { key: "kitchen", name: "Kitchen", kind: "kitchen", areaSqm: 24, assetId: "asset-kitchen", links: [{ to: "terrace", label: "Terrace", x: 0.48, y: 0.45 }] },
  { key: "dining", name: "Dining room", kind: "dining", areaSqm: 18, assetId: "asset-dining", links: [{ to: "kitchen", label: "Kitchen", x: 0.12, y: 0.52 }, { to: "terrace", label: "Terrace", x: 0.8, y: 0.5 }] },
  { key: "primary", name: "Primary bedroom", kind: "primary_bedroom", areaSqm: 26, assetId: "asset-bedroom" },
  { key: "bedroom-two", name: "Second bedroom", kind: "bedroom", areaSqm: 16, assetId: "asset-bedroom-two", links: [{ to: "terrace", label: "Terrace", x: 0.26, y: 0.58 }] },
  { key: "bedroom-three", name: "Third bedroom", kind: "bedroom", areaSqm: 17, assetId: "asset-bedroom-three" },
  { key: "bathroom", name: "Primary bathroom", kind: "bathroom", areaSqm: 9, assetId: "asset-bathroom", links: [{ to: "primary", label: "Primary bedroom", x: 0.14, y: 0.5 }] },
  { key: "dressing", name: "Dressing room", kind: "other", areaSqm: 8, assetId: "asset-dressing", links: [{ to: "primary", label: "Primary bedroom", x: 0.5, y: 0.44 }] },
  { key: "terrace", name: "Terrace", kind: "terrace", areaSqm: 24, assetId: "asset-terrace" },
];

const PENTHOUSE_ROOMS: RoomSeed[] = [
  { key: "living", name: "Living room", kind: "living", areaSqm: 64, assetId: "asset-penthouse-living", links: [{ to: "gallery", label: "Upper gallery", x: 0.6, y: 0.66 }] },
  { key: "dining", name: "Dining room", kind: "dining", areaSqm: 30, assetId: "asset-penthouse-dining", links: [{ to: "living", label: "Living room", x: 0.13, y: 0.52 }, { to: "terrace", label: "Terrace", x: 0.87, y: 0.46 }] },
  { key: "kitchen", name: "Kitchen", kind: "kitchen", areaSqm: 28, assetId: "asset-kitchen", links: [{ to: "terrace", label: "Terrace", x: 0.48, y: 0.45 }] },
  { key: "breakfast", name: "Breakfast room", kind: "dining", areaSqm: 20, assetId: "asset-dining", links: [{ to: "kitchen", label: "Kitchen", x: 0.12, y: 0.52 }, { to: "terrace", label: "Terrace", x: 0.8, y: 0.5 }] },
  { key: "guest", name: "Guest bedroom", kind: "bedroom", areaSqm: 24, assetId: "asset-bedroom-three" },
  { key: "gallery", name: "Upper gallery", kind: "gallery", areaSqm: 28, assetId: "asset-penthouse-gallery", links: [{ to: "living", label: "Living room", x: 0.6, y: 0.8 }] },
  { key: "winter", name: "Winter garden", kind: "other", areaSqm: 20, assetId: "asset-winter-garden", links: [{ to: "terrace", label: "Terrace", x: 0.8, y: 0.48 }] },
  { key: "primary", name: "Primary bedroom", kind: "primary_bedroom", areaSqm: 36, assetId: "asset-bedroom" },
  { key: "bedroom-two", name: "Second bedroom", kind: "bedroom", areaSqm: 18, assetId: "asset-bedroom-two", links: [{ to: "terrace", label: "Terrace", x: 0.26, y: 0.58 }] },
  { key: "bedroom-three", name: "Third bedroom", kind: "bedroom", areaSqm: 18, assetId: "asset-penthouse-bedroom-three" },
  { key: "bathroom", name: "Primary bathroom", kind: "bathroom", areaSqm: 10, assetId: "asset-bathroom", links: [{ to: "primary", label: "Primary bedroom", x: 0.14, y: 0.5 }] },
  { key: "dressing", name: "Dressing room", kind: "other", areaSqm: 9, assetId: "asset-dressing", links: [{ to: "primary", label: "Primary bedroom", x: 0.5, y: 0.44 }] },
  { key: "terrace", name: "Terrace", kind: "terrace", areaSqm: 64, assetId: "asset-terrace" },
];

type PlanRegions = Partial<Record<RoomKey, [number, number][]>>;

const box = (left: number, top: number, right: number, bottom: number): [number, number][] => [
  [left, top], [right, top], [right, bottom], [left, bottom],
];

/** Rooms traced on the 1024 x 768 cutaways. */
const TYPICAL_PLAN: PlanRegions = {
  kitchen: [[310, 66], [553, 66], [553, 122], [560, 122], [560, 227], [310, 227]],
  living: box(262, 229, 541, 397),
  dining: box(567, 70, 770, 228),
  primary: [[182, 402], [404, 402], [404, 460], [388, 606], [342, 606], [322, 598], [182, 598]],
  "bedroom-two": box(620, 248, 770, 414),
  "bedroom-three": [[622, 430], [774, 430], [774, 612], [552, 612], [552, 464], [622, 464]],
  bathroom: box(416, 464, 487, 605),
  dressing: box(178, 608, 306, 704),
  terrace: [[791, 70], [918, 70], [932, 224], [946, 224], [958, 700], [676, 700], [676, 640], [791, 630]],
};

const PENTHOUSE_LOWER_PLAN: PlanRegions = {
  kitchen: box(310, 64, 556, 228),
  breakfast: box(570, 68, 780, 234),
  living: [[262, 232], [532, 232], [532, 440], [322, 440], [322, 398], [262, 398]],
  dining: box(546, 262, 778, 446),
  guest: [[180, 415], [316, 415], [316, 446], [406, 446], [388, 600], [345, 600], [320, 578], [180, 578]],
  dressing: box(178, 592, 305, 700),
  terrace: [[800, 66], [936, 66], [945, 228], [958, 228], [964, 700], [678, 700], [678, 616], [798, 612]],
};

const PENTHOUSE_UPPER_PLAN: PlanRegions = {
  gallery: box(318, 72, 552, 226),
  living: box(318, 256, 480, 374),
  winter: box(566, 72, 768, 222),
  primary: [[178, 402], [396, 402], [396, 450], [378, 602], [330, 602], [310, 592], [174, 592]],
  "bedroom-two": box(620, 243, 768, 408),
  "bedroom-three": [[626, 424], [778, 424], [778, 610], [536, 610], [536, 508], [560, 508], [560, 474], [626, 474]],
  bathroom: box(410, 462, 476, 602),
  dressing: box(166, 604, 298, 700),
  terrace: [[786, 68], [914, 68], [930, 220], [942, 220], [956, 698], [670, 698], [670, 634], [790, 624]],
};

function mirrored(plan: PlanRegions): PlanRegions {
  return Object.fromEntries(
    Object.entries(plan).map(([key, points]) => [key, points.map(([x, y]) => [1024 - x, y])]),
  );
}

function roomsOf(residenceId: string, seeds: RoomSeed[]): Room[] {
  return seeds.map((seed) => ({
    id: `${residenceId}-${seed.key}`,
    residenceId,
    name: seed.name,
    kind: seed.kind,
    areaSqm: seed.areaSqm,
    sceneId: `${residenceId}-scene-${seed.key}`,
    galleryAssetIds: [seed.assetId],
  }));
}

function roomScenesOf(residenceId: string, seeds: RoomSeed[]): Scene[] {
  return seeds.map((seed) => ({
    id: `${residenceId}-scene-${seed.key}`,
    type: "room",
    title: seed.name,
    mediaAssetId: seed.assetId,
    residenceId,
    roomId: `${residenceId}-${seed.key}`,
    visualizationMode: "image_cinematic",
    transition: { type: "crossfade", durationMs: 700 },
    hotspots: (seed.links ?? []).map((link) => ({
      id: `${residenceId}-${seed.key}-to-${link.to}`,
      label: link.label,
      kind: "navigation",
      position: { x: link.x, y: link.y },
      target: { roomId: `${residenceId}-${link.to}` },
      confidence: "verified",
    })),
  }));
}

function planScene(
  residenceId: string,
  planId: string,
  assetId: string,
  regions: PlanRegions,
  seeds: RoomSeed[],
): Scene {
  return {
    id: `${planId}-scene`,
    type: "floor_plan",
    title: "Floor plan",
    floorPlanId: planId,
    mediaAssetId: assetId,
    residenceId,
    visualizationMode: "image_cinematic",
    transition: { type: "crossfade", durationMs: 650 },
    hotspots: seeds.flatMap((seed) => {
      const points = regions[seed.key];
      if (!points) return [];
      const polygon = traced(1024, 768, points);
      return [
        {
          id: `${planId}-${seed.key}`,
          label: seed.name,
          kind: "room" as const,
          position: middle(polygon),
          polygon,
          target: { roomId: `${residenceId}-${seed.key}` },
          confidence: "verified" as const,
        },
      ];
    }),
  };
}

function typicalResidence(unit: Unit): Residence {
  const left = unit.side === "A";
  return {
    id: unit.id,
    buildingId: "bldg-aurelis",
    floorId: `floor-${unit.level}`,
    unitNumber: `${unit.level}${unit.side}`,
    name: `Residence ${unit.level}${unit.side}`,
    typeLabel: left ? "Harbour residence, west side" : "Harbour residence, east side",
    bedrooms: 3,
    bathrooms: 2,
    interiorSqm: 184,
    exteriorSqm: 24,
    price: unit.price,
    currency: "EUR",
    availability: unit.availability,
    floorPlanIds: [`${unit.id}-plan`],
    roomIds: TYPICAL_ROOMS.map((room) => `${unit.id}-${room.key}`),
    isDuplex: false,
  };
}

const LEVELS = [1, 2, 3, 4, 5, 6];

function buildingHotspots(): Hotspot[] {
  const region = (kind: "floor" | "residence", id: string, label: string, polygon: Point[]): Hotspot => ({
    id: `hs-${id}`,
    label,
    kind,
    position: middle(polygon),
    polygon,
    target: kind === "floor" ? { floorId: id } : { residenceId: id },
    confidence: "verified",
  });
  return [
    region("floor", "floor-7", "Penthouse", PENTHOUSE_REGION),
    region("residence", "res-ph", "Penthouse", PENTHOUSE_REGION),
    ...LEVELS.flatMap((level) => {
      const above = SLABS[6 - level]!;
      const below = SLABS[7 - level]!;
      return [
        region("floor", `floor-${level}`, `Level ${level}`, wholeFloor(above, below)),
        region("residence", `res-${level}a`, `Residence ${level}A`, leftOf(above, below)),
        region("residence", `res-${level}b`, `Residence ${level}B`, rightOf(above, below)),
      ];
    }),
  ];
}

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
    residenceCount: 13,
    buildingCount: 1,
    completionLabel: "Fictional completion 2028",
    fictionalNotice: FICTIONAL_NOTICE,
  },
  description:
    "A fictional waterfront building of thirteen homes on a quiet harbour quay, made to show what a Veyora showroom can do.",
  assets: [
    { id: "asset-exterior", kind: "exterior", src: "/demo/aurelis/exterior-hero.jpg", alt: "Fictional waterfront residential building with six floors of terraces and a penthouse", width: 1920, height: 1080, focalPoint: { x: 0.615, y: 0.42 } },
    { id: "asset-living", kind: "interior", src: "/demo/aurelis/living.jpg", alt: "Fictional high-floor living room with harbour view", width: 1280, height: 720 },
    { id: "asset-kitchen", kind: "interior", src: "/demo/aurelis/kitchen.jpg", alt: "Fictional kitchen and dining room", width: 1280, height: 720 },
    { id: "asset-bedroom", kind: "interior", src: "/demo/aurelis/bedroom.jpg", alt: "Fictional primary bedroom", width: 1280, height: 720 },
    { id: "asset-terrace", kind: "interior", src: "/demo/aurelis/terrace.jpg", alt: "Fictional private terrace", width: 1280, height: 720 },
    { id: "asset-penthouse-living", kind: "interior", src: "/demo/aurelis/penthouse-living.jpg", alt: "Fictional duplex penthouse living room", width: 1280, height: 720 },
    { id: "asset-penthouse-gallery", kind: "interior", src: "/demo/aurelis/penthouse-gallery.jpg", alt: "Fictional penthouse upper gallery", width: 1280, height: 720 },
    { id: "asset-dining", kind: "interior", src: "/demo/aurelis/dining.jpg", alt: "Fictional dining room opening to the kitchen and terrace", width: 1280, height: 720 },
    { id: "asset-bedroom-two", kind: "interior", src: "/demo/aurelis/bedroom-two.jpg", alt: "Fictional second bedroom with a door to the terrace", width: 1280, height: 720 },
    { id: "asset-bedroom-three", kind: "interior", src: "/demo/aurelis/bedroom-three.jpg", alt: "Fictional third bedroom with a desk by the window", width: 1280, height: 720 },
    { id: "asset-bathroom", kind: "interior", src: "/demo/aurelis/bathroom.jpg", alt: "Fictional travertine bathroom beside the primary bedroom", width: 1280, height: 720 },
    { id: "asset-dressing", kind: "interior", src: "/demo/aurelis/dressing.jpg", alt: "Fictional dressing room opening to the primary bedroom", width: 1280, height: 720 },
    { id: "asset-penthouse-dining", kind: "interior", src: "/demo/aurelis/penthouse-dining.jpg", alt: "Fictional penthouse dining room beside the living room", width: 1280, height: 720 },
    { id: "asset-penthouse-bedroom-three", kind: "interior", src: "/demo/aurelis/penthouse-bedroom-three.jpg", alt: "Fictional penthouse third bedroom with a harbour view", width: 1280, height: 720 },
    { id: "asset-winter-garden", kind: "interior", src: "/demo/aurelis/winter-garden.jpg", alt: "Fictional penthouse winter garden with a door to the terrace", width: 1280, height: 720 },
    { id: "asset-plan-a", kind: "floor_plan", src: "/demo/aurelis/cutaway-a.jpg", alt: "Furnished cutaway of a fictional three-bedroom residence", width: 1152, height: 864 },
    { id: "asset-plan-b", kind: "floor_plan", src: "/demo/aurelis/cutaway-b.jpg", alt: "Furnished cutaway of a fictional three-bedroom residence, mirrored", width: 1152, height: 864 },
    { id: "asset-plan-ph-lower", kind: "floor_plan", src: "/demo/aurelis/cutaway-penthouse-lower.jpg", alt: "Furnished cutaway of the fictional penthouse, lower level", width: 1152, height: 864 },
    { id: "asset-plan-ph-upper", kind: "floor_plan", src: "/demo/aurelis/cutaway-penthouse-upper.jpg", alt: "Furnished cutaway of the fictional penthouse, upper level", width: 1152, height: 864 },
    { id: "asset-pool", kind: "amenity", src: "/demo/aurelis/pool.jpg", alt: "Fictional residents pool", width: 1280, height: 720 },
    { id: "asset-lounge", kind: "amenity", src: "/demo/aurelis/lounge.jpg", alt: "Fictional residents lounge", width: 1280, height: 720 },
    { id: "asset-lobby", kind: "amenity", src: "/demo/aurelis/lobby.jpg", alt: "Fictional arrival lobby", width: 1280, height: 720 },
    { id: "asset-gym", kind: "amenity", src: "/demo/aurelis/gym.jpg", alt: "Fictional residents gym", width: 1280, height: 720 },
    { id: "asset-spa", kind: "amenity", src: "/demo/aurelis/spa.jpg", alt: "Fictional spa room", width: 1280, height: 720 },
    { id: "asset-rooftop", kind: "amenity", src: "/demo/aurelis/rooftop.jpg", alt: "Fictional rooftop terrace", width: 1280, height: 720 },
  ],
  buildings: [
    { id: "bldg-aurelis", name: "Aurelis House", floorIds: [...LEVELS.map((level) => `floor-${level}`), "floor-7"] },
  ],
  floors: [
    ...LEVELS.map((level) => ({
      id: `floor-${level}`,
      buildingId: "bldg-aurelis",
      level,
      label: `Level ${level}`,
      residenceIds: [`res-${level}a`, `res-${level}b`],
    })),
    { id: "floor-7", buildingId: "bldg-aurelis", level: 7, label: "Penthouse", residenceIds: ["res-ph"] },
  ],
  residences: [
    ...UNITS.map(typicalResidence),
    {
      id: "res-ph",
      buildingId: "bldg-aurelis",
      floorId: "floor-7",
      unitNumber: "PH",
      name: "Duplex Penthouse",
      typeLabel: "Two levels with a roof terrace",
      bedrooms: 4,
      bathrooms: 3,
      interiorSqm: 342,
      exteriorSqm: 96,
      price: 6400000,
      currency: "EUR",
      availability: "available",
      floorPlanIds: ["res-ph-plan-lower", "res-ph-plan-upper"],
      roomIds: PENTHOUSE_ROOMS.map((room) => `res-ph-${room.key}`),
      isDuplex: true,
    },
  ],
  rooms: [...UNITS.flatMap((unit) => roomsOf(unit.id, TYPICAL_ROOMS)), ...roomsOf("res-ph", PENTHOUSE_ROOMS)],
  floorPlans: [
    ...UNITS.map((unit) => ({
      id: `${unit.id}-plan`,
      residenceId: unit.id,
      levelLabel: "Residence plan",
      assetId: unit.side === "A" ? "asset-plan-a" : "asset-plan-b",
      sceneId: `${unit.id}-plan-scene`,
    })),
    { id: "res-ph-plan-lower", residenceId: "res-ph", levelLabel: "Lower level", assetId: "asset-plan-ph-lower", sceneId: "res-ph-plan-lower-scene" },
    { id: "res-ph-plan-upper", residenceId: "res-ph", levelLabel: "Upper level", assetId: "asset-plan-ph-upper", sceneId: "res-ph-plan-upper-scene" },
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
      hotspots: [],
    },
    {
      id: "scene-floors",
      type: "floor_explorer",
      title: "Select a floor",
      mediaAssetId: "asset-exterior",
      buildingId: "bldg-aurelis",
      visualizationMode: "image_cinematic",
      transition: { type: "crossfade", durationMs: 800 },
      hotspots: buildingHotspots(),
    },
    {
      id: "scene-residences",
      type: "residence_selector",
      title: "Select a residence",
      mediaAssetId: "asset-exterior",
      visualizationMode: "image_cinematic",
      transition: { type: "crossfade", durationMs: 650 },
      hotspots: [],
    },
    ...UNITS.flatMap((unit) => [
      planScene(
        unit.id,
        `${unit.id}-plan`,
        unit.side === "A" ? "asset-plan-a" : "asset-plan-b",
        unit.side === "A" ? TYPICAL_PLAN : mirrored(TYPICAL_PLAN),
        TYPICAL_ROOMS,
      ),
      ...roomScenesOf(unit.id, TYPICAL_ROOMS),
    ]),
    planScene("res-ph", "res-ph-plan-lower", "asset-plan-ph-lower", PENTHOUSE_LOWER_PLAN, PENTHOUSE_ROOMS),
    planScene("res-ph", "res-ph-plan-upper", "asset-plan-ph-upper", PENTHOUSE_UPPER_PLAN, PENTHOUSE_ROOMS),
    ...roomScenesOf("res-ph", PENTHOUSE_ROOMS),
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
