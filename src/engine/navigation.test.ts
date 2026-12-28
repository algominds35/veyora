import assert from "node:assert/strict";
import { test } from "node:test";
import { aurelisShowroom } from "@/data/aurelis";
import { indexShowroom } from "./index-config";
import { hotspotToward, mediaForView, placeOf, residenceView, roomsOnPlan, upcomingImages } from "./navigation";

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
  const bare = {
    ...aurelisShowroom,
    residences: [],
    floors: [],
    scenes: aurelisShowroom.scenes.map((scene) => ({ ...scene, hotspots: [] })),
  };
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
  const floors = { kind: "floors", buildingId: "bldg-aurelis" } as const;
  assert.equal(mediaForView(floors, aurelisShowroom, index)?.hotspots.length, 7);
  assert.deepEqual(mediaForView(floors, unverified, indexShowroom(unverified))?.hotspots, []);
});

test("each level of a duplex lists the rooms that are on it", () => {
  const penthouse = index.residences.get("res-ph")!;
  const rooms = penthouse.roomIds.map((id) => index.rooms.get(id)!);
  const names = (planId: string) => roomsOnPlan(rooms, planId, penthouse, index).map((room) => room.name);
  assert.ok(names("res-ph-plan-lower").includes("Kitchen"));
  assert.ok(!names("res-ph-plan-lower").includes("Winter garden"));
  assert.ok(!names("res-ph-plan-upper").includes("Kitchen"));
});

test("each building has its own picture, floors and part of the model", () => {
  const quay = mediaForView({ kind: "floors", buildingId: "bldg-quay" }, aurelisShowroom, index)!;
  assert.match(quay.src, /quay-house/);
  assert.deepEqual(quay.hotspots.map((hotspot) => hotspot.label), ["Second floor", "First floor", "Garden level"]);
  assert.deepEqual(quay.model?.focus, ["Quay House"]);
  assert.deepEqual(quay.model?.regions.map((region) => region.node), ["Second floor", "First floor", "Garden level"]);
});

test("the model opens buildings from the whole site, and residences from one floor", () => {
  const site = mediaForView({ kind: "exterior" }, aurelisShowroom, index)!.model!;
  assert.deepEqual(site.regions.map((region) => region.hotspot.label), ["Aurelis House", "Quay House", "Harbour pool"]);
  assert.deepEqual(site.focus, []);
  const floor = mediaForView({ kind: "residences", floorId: "floor-3" }, aurelisShowroom, index)!.model!;
  assert.deepEqual(floor.regions.map((region) => region.node), ["Residence 3A", "Residence 3B"]);
  assert.deepEqual(floor.focus, ["Level 3"]);
});

test("the camera pulls back from the place the buyer just left", () => {
  const place = placeOf({ kind: "room", residenceId: "res-3a", roomId: "res-3a-kitchen" }, aurelisShowroom, index);
  assert.equal(place.building?.name, "Aurelis House");
  assert.equal(place.floor?.level, 3);
  const spot = (view: Parameters<typeof mediaForView>[0]) =>
    hotspotToward(mediaForView(view, aurelisShowroom, index)!.hotspots, place)?.id;
  assert.equal(spot({ kind: "plan", residenceId: "res-3a", planId: "res-3a-plan" }), "res-3a-plan-kitchen");
  assert.equal(spot({ kind: "residences", floorId: "floor-3" }), "hs-res-3a");
  assert.equal(spot({ kind: "exterior" }), "hs-bldg-aurelis");
});
