// Turns the descriptions below into the numbers pictures are compared with, in
// src/generation/vision/subjects.json. Run it again after changing a description:
//   npm i --no-save @huggingface/tokenizers && node scripts/build-picture-subjects.mjs
import { writeFile } from "node:fs/promises";
import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web";

const MODEL = "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523";
const LENGTH = 77;
const END = 49407;

const DESCRIPTIONS = {
  exterior: ["an architectural rendering of an apartment tower", "a photo of a modern residential building exterior", "the facade of a residential building with balconies", "a tall glass skyscraper seen from the street", "a luxury apartment building at dusk", "the entrance of a residential building seen from outside", "a villa seen from its garden"],
  aerial: ["an aerial view of a residential development", "a bird's eye view of buildings and the sea", "a drone photo of a neighbourhood with towers"],
  surroundings: ["a photo of a city skyline", "a photo of a beach and the sea", "a photo of a marina with boats", "people in a street cafe", "a photo of a park in the city", "a shopping street", "a golf course", "a famous landmark", "a market hall with food stalls", "a stadium"],
  map: ["a map of a city with locations marked", "a site plan of a development", "a location map with roads"],
  floor_plan: ["an architectural floor plan of an apartment", "a black and white floor plan drawing with rooms", "a floor plate with several apartments"],
  living: ["a living room with a sofa", "an open-plan living room with large windows", "a luxury living room interior with a sofa and coffee table"],
  kitchen: ["a kitchen with cabinets and an island", "a modern fitted kitchen with an oven", "a kitchen counter with a sink", "an open-plan kitchen and dining area in an apartment"],
  dining: ["a dining room with a dining table and chairs", "a dining table set for dinner in an apartment", "a dining table beside a window in a home"],
  bedroom: ["a bedroom with a bed", "a luxury master bedroom with a double bed", "a bedroom with large windows and an armchair"],
  bathroom: ["a bathroom with a bathtub", "a bathroom with a sink and mirror", "a marble bathroom with a shower"],
  terrace: ["a private balcony with outdoor furniture and a view", "an apartment terrace with outdoor seating"],
  dressing: ["a walk-in closet with clothes", "a dressing room with wardrobes"],
  hall: ["an entrance hall of an apartment", "an apartment corridor with a console table"],
  study: ["a home office with a desk"],
  pool: ["a swimming pool with sun loungers", "an infinity pool on a rooftop", "people swimming in a pool", "an indoor swimming pool"],
  gym: ["a gym with exercise machines", "a fitness room with treadmills", "a yoga studio"],
  spa: ["a spa with a sauna", "a steam room", "a massage treatment room", "a relaxation room with loungers in a spa"],
  lobby: ["a grand hotel-like lobby with a reception desk", "a double-height residents' lobby"],
  lounge: ["a residents' lounge with armchairs", "a library with bookshelves and armchairs", "a bar lounge"],
  cinema: ["a private cinema room with rows of seats"],
  coworking: ["a co-working space with desks", "a meeting room"],
  playground: ["a children's playground", "a kids' play room"],
  garden: ["a landscaped garden with paths and planting", "a landscaped courtyard between buildings"],
  restaurant: ["a private dining room for residents with a long table", "a restaurant interior with many tables"],
  sports: ["a tennis court", "a padel court"],
  car: ["a car in a garage", "a sports car", "a car elevator"],
  detail: ["a close-up of a marble texture", "a material sample board", "a close-up of a tap", "a close-up of fabric", "a decorative object", "a close-up of food or a drink", "a close-up of flowers", "a close-up of a hand holding an object"],
  portrait: ["a portrait of a man in a suit", "a portrait of a woman smiling", "a group of people talking", "a person walking", "people dancing on a stage"],
  plain: ["a company logo on a plain background", "text on a plain background", "an abstract pattern", "a plain gradient background"],
};

const fetched = async (file) => new Uint8Array(await (await fetch(`${MODEL}/${file}`)).arrayBuffer());
const tokenizer = new Tokenizer(JSON.parse(new TextDecoder().decode(await fetched("tokenizer.json"))), {});
const session = await ort.InferenceSession.create(await fetched("onnx/text_model_quantized.onnx"));

const result = {};
for (const [subject, texts] of Object.entries(DESCRIPTIONS)) {
  result[subject] = [];
  for (const text of texts) {
    const ids = tokenizer.encode(text).ids.slice(0, LENGTH);
    const padded = [...ids, ...Array(LENGTH - ids.length).fill(END)];
    const input = new ort.Tensor("int64", BigInt64Array.from(padded.map(BigInt)), [1, LENGTH]);
    const { data } = (await session.run({ input_ids: input })).text_embeds;
    const largest = Math.max(...Array.from(data, Math.abs));
    result[subject].push(Buffer.from(Int8Array.from(data, (value) => Math.round((value / largest) * 127))).toString("base64"));
  }
}
await writeFile(new URL("../src/generation/vision/subjects.json", import.meta.url), `${JSON.stringify(result, null, 1)}\n`);
