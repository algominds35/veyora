import assert from "node:assert/strict";
import { test } from "node:test";
import { aurelisShowroom } from "@/data/aurelis";
import { indexShowroom } from "./index-config";
import { mediaForView, residenceView, upcomingImages } from "./navigation";

const index = indexShowroom(aurelisShowroom);

test("the next images include every room of the open residence, once each", () => {
  const residence = index.residences.get("res-12a")!;
  const sources = upcomingImages(residenceView(residence), aurelisShowroom, index);
  assert.equal(new Set(sources).size, sources.length);
  for (const roomId of residence.roomIds) {
    const media = mediaForView({ kind: "room", residenceId: residence.id, roomId }, aurelisShowroom, index);
    assert.ok(media && sources.includes(media.src));
  }
});

test("a showroom without residences has nothing to fetch from the exterior", () => {
  const bare = { ...aurelisShowroom, residences: [], floors: [] };
  assert.deepEqual(upcomingImages({ kind: "exterior" }, bare, indexShowroom(bare)), []);
});
