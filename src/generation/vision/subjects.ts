import type { ImageCategory, RoomKind } from "../model";
import embedded from "./subjects.json";

/** What a picture can show, and how a showroom uses it. */
export type Subject = {
  category: ImageCategory;
  roomKind?: RoomKind;
  /** What buyers call it when the material does not say. */
  name?: string;
  /** Pictures that set a mood and show nothing of the property. */
  decorative?: boolean;
};

export const SUBJECTS = {
  exterior: { category: "exterior" },
  aerial: { category: "aerial" },
  surroundings: { category: "surroundings" },
  map: { category: "master_plan" },
  floor_plan: { category: "floor_plan" },
  living: { category: "interior", roomKind: "living", name: "Living room" },
  kitchen: { category: "interior", roomKind: "kitchen", name: "Kitchen" },
  dining: { category: "interior", roomKind: "dining", name: "Dining area" },
  bedroom: { category: "interior", roomKind: "bedroom", name: "Bedroom" },
  bathroom: { category: "interior", roomKind: "bathroom", name: "Bathroom" },
  terrace: { category: "interior", roomKind: "terrace", name: "Terrace" },
  dressing: { category: "interior", roomKind: "other", name: "Dressing room" },
  hall: { category: "interior", roomKind: "other", name: "Entrance hall" },
  study: { category: "interior", roomKind: "other", name: "Study" },
  pool: { category: "amenity", name: "Swimming pool" },
  gym: { category: "amenity", name: "Gym" },
  spa: { category: "amenity", name: "Spa" },
  lobby: { category: "amenity", name: "Lobby" },
  lounge: { category: "amenity", name: "Residents’ lounge" },
  cinema: { category: "amenity", name: "Cinema" },
  coworking: { category: "amenity", name: "Co-working space" },
  playground: { category: "amenity", name: "Children’s play area" },
  garden: { category: "amenity", name: "Gardens" },
  restaurant: { category: "amenity", name: "Private dining" },
  sports: { category: "amenity", name: "Sports court" },
  car: { category: "unknown", decorative: true },
  detail: { category: "unknown", decorative: true },
  portrait: { category: "unknown", decorative: true },
  plain: { category: "unknown", decorative: true },
} satisfies Record<string, Subject>;

export type SubjectId = keyof typeof SUBJECTS;

const LENGTH = 512;

function unpack(text: string): Float32Array {
  const values = Float32Array.from(new Int8Array(Buffer.from(text, "base64")));
  const length = Math.hypot(...values);
  return values.map((value) => value / length);
}

const VECTORS = Object.entries(embedded as Record<SubjectId, string[]>).flatMap(([subject, texts]) =>
  texts.map((text) => ({ subject: subject as SubjectId, vector: unpack(text) })),
);

export type Likelihoods = Partial<Record<SubjectId, number>>;

/** Compares a picture with every description. The result adds up to one. */
export function likelihoodsOf(picture: ArrayLike<number>): Likelihoods {
  const length = Math.hypot(...Array.from(picture));
  const scores = VECTORS.map(({ subject, vector }) => {
    let sum = 0;
    for (let index = 0; index < LENGTH; index += 1) {
      sum += vector[index]! * (picture[index]! / length);
    }
    return { subject, score: sum * 100 };
  });
  const highest = Math.max(...scores.map(({ score }) => score));
  const weights = scores.map(({ subject, score }) => ({ subject, weight: Math.exp(score - highest) }));
  const total = weights.reduce((sum, { weight }) => sum + weight, 0);
  const result: Likelihoods = {};
  for (const { subject, weight } of weights) {
    result[subject] = (result[subject] ?? 0) + weight / total;
  }
  return result;
}

export type Recognition = Subject & { certain: boolean; likelihood: number };

/** What the picture most likely shows, or null when it could be several things. */
export function recognize(likelihoods: Likelihoods): Recognition | null {
  const entries = (Object.entries(likelihoods) as Array<[SubjectId, number]>).map(([id, likelihood]) => ({
    subject: SUBJECTS[id] as Subject,
    likelihood,
  }));
  const kinds = new Map<ImageCategory, number>();
  for (const { subject, likelihood } of entries) {
    kinds.set(subject.category, (kinds.get(subject.category) ?? 0) + likelihood);
  }
  const [category, share] = [...kinds].sort((a, b) => b[1] - a[1])[0] ?? [];
  const best = entries.filter(({ subject }) => subject.category === category).sort((a, b) => b.likelihood - a.likelihood)[0];
  if (!best || share! < 0.42 || best.likelihood < 0.26) {
    return null;
  }
  return { ...best.subject, likelihood: best.likelihood, certain: share! >= 0.6 && best.likelihood >= 0.5 };
}
