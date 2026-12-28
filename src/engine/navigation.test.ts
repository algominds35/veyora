import assert from "node:assert/strict";
import { test } from "node:test";
import { aurelisShowroom } from "@/data/aurelis";
import { indexShowroom } from "./index-config";
import { hasFloorRegions, mediaForView, residenceView, roomsOnPlan, upcomingImages } from "./navigation";

const index = indexShowroom(aurelisShowroom);

test("the next images include every room of the open residence, once each", () => {
  const residence = index.residences.get("res-4a")!;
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

test("floors that nobody has verified are not drawn on the building", () => {
  const unverified = {
    ...aurelisShowroom,
    scenes: aurelisShowroom.scenes.map((scene) => ({
      ...scene,
      hotspots: scene.hotspots.map((hotspot) => ({ ...hotspot, confidence: "suggested" as const })),
    })),
  };
  assert.equal(hasFloorRegions(aurelisShowroom), true);
  assert.equal(hasFloorRegions(unverified), false);
  assert.deepEqual(mediaForView({ kind: "floors" }, unverified, indexShowroom(unverified))?.hotspots, []);
});

test("each level of a duplex lists the rooms that are on it", () => {
  const penthouse = index.residences.get("res-ph")!;
  const rooms = penthouse.roomIds.map((id) => index.rooms.get(id)!);
  const names = (planId: string) => roomsOnPlan(rooms, planId, penthouse, index).map((room) => room.name);
  assert.ok(names("res-ph-plan-lower").includes("Kitchen"));
  assert.ok(!names("res-ph-plan-lower").includes("Winter garden"));
  assert.ok(!names("res-ph-plan-upper").includes("Kitchen"));
});
