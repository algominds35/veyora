import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertCanGenerate, emptyLedger, fingerprintScene, readGenerationLimits } from "./guard";
import { estimateCinematicScene } from "./pricing";
import { planOneCinematicScene } from "./plan";
import { suitableArchitecturalImages } from "./suitable";

describe("Higgsfield cinematic planning", () => {
  it("prices a five-second 480p draft from the documented rate", () => {
    assert.equal(estimateCinematicScene(5, "480p").usd, 0.245);
    assert.equal(estimateCinematicScene(5, "1080p").usd, 0.985);
  });

  it("picks architectural stills and leaves plans and models out", () => {
    const chosen = suitableArchitecturalImages([
      { id: "plan", kind: "floor_plan", src: "/plan.jpg", alt: "Plan" },
      { id: "front", kind: "exterior", src: "/front.jpg", alt: "Front" },
      { id: "model", kind: "model_3d", src: "/tower.glb", alt: "Model" },
      { id: "room", kind: "interior", src: "/room.jpg", alt: "Room" },
    ]);
    assert.deepEqual(
      chosen.map((item) => item.assetId),
      ["front", "room"],
    );
  });

  it("blocks paid generation when the spend limit is zero", () => {
    const limits = readGenerationLimits({
      HIGGSFIELD_ALLOW_PAID: "on",
      HIGGSFIELD_SPEND_LIMIT_USD: "0",
      HIGGSFIELD_API_KEY: "test-key",
    });
    assert.throws(
      () =>
        assertCanGenerate(
          limits,
          emptyLedger(),
          estimateCinematicScene(),
          fingerprintScene({ assetId: "front", kind: "exterior_flyover", durationSeconds: 5, resolution: "480p" }),
        ),
      /switched off/,
    );
  });

  it("refuses a duplicate fingerprint and a spend overrun", () => {
    const estimate = estimateCinematicScene();
    const fingerprint = fingerprintScene({
      assetId: "front",
      kind: "exterior_flyover",
      durationSeconds: 5,
      resolution: "480p",
    });
    const limits = {
      allowPaid: true,
      spendLimitUsd: 0.2,
      sceneQuota: 2,
      hasKey: true,
    };
    assert.throws(() => assertCanGenerate(limits, emptyLedger(), estimate, fingerprint), /spending limit/);
    assert.throws(
      () =>
        assertCanGenerate(
          { ...limits, spendLimitUsd: 10 },
          { spentUsd: 0.245, scenes: 1, fingerprints: [fingerprint] },
          estimate,
          fingerprint,
        ),
      /already generated/,
    );
  });

  it("plans one Aurelis-style exterior without submitting a paid request", () => {
    const previous = {
      allow: process.env.HIGGSFIELD_ALLOW_PAID,
      limit: process.env.HIGGSFIELD_SPEND_LIMIT_USD,
      key: process.env.HIGGSFIELD_API_KEY,
    };
    delete process.env.HIGGSFIELD_ALLOW_PAID;
    process.env.HIGGSFIELD_SPEND_LIMIT_USD = "0";
    delete process.env.HIGGSFIELD_API_KEY;
    try {
      const plan = planOneCinematicScene([
        { id: "asset-development", kind: "exterior", src: "/demo/aurelis/development.jpg", alt: "Aurelis" },
      ]);
      assert.equal(plan?.assetId, "asset-development");
      assert.equal(plan?.paidGeneration, "blocked");
      assert.equal(plan?.estimate.usd, 0.245);
    } finally {
      if (previous.allow === undefined) delete process.env.HIGGSFIELD_ALLOW_PAID;
      else process.env.HIGGSFIELD_ALLOW_PAID = previous.allow;
      if (previous.limit === undefined) delete process.env.HIGGSFIELD_SPEND_LIMIT_USD;
      else process.env.HIGGSFIELD_SPEND_LIMIT_USD = previous.limit;
      if (previous.key === undefined) delete process.env.HIGGSFIELD_API_KEY;
      else process.env.HIGGSFIELD_API_KEY = previous.key;
    }
  });
});
