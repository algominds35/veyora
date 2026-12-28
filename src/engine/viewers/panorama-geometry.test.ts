import assert from "node:assert/strict";
import { test } from "node:test";
import { directionOf, dragTurn, turn } from "./panorama-geometry";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("the middle row of a panorama is the horizon, and its top is straight up", () => {
  near(directionOf({ x: 0.3, y: 0.5 }).y, 0);
  near(directionOf({ x: 0.3, y: 0 }).y, 1);
});

test("a buyer can turn all the way around but not over the top", () => {
  near(turn({ x: 0.95, y: 0.5 }, { x: 0.1, y: 0 }).x, 0.05);
  near(turn({ x: 0.02, y: 0.5 }, { x: -0.05, y: 0 }).x, 0.97);
  assert.ok(turn({ x: 0.5, y: 0.5 }, { x: 0, y: -3 }).y > 0);
});

test("a drag moves the picture with the finger", () => {
  const { x, y } = dragTurn({ x: 100, y: -50 }, 500, 60);
  near(x, -12 / 360);
  near(y, 6 / 180);
});
