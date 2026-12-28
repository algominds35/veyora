"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import type { FittedImageBox, ImageAlign, Size } from "../geometry";
import type { SceneMedia } from "../navigation";
import type { Hotspot, Point } from "../schema";
import { HotspotLayer } from "./HotspotLayer";
import { SceneStage } from "./SceneStage";

type SceneTransitionProps = {
  media: SceneMedia | null;
  /** Where the buyer clicked, as a share of the outgoing image. The camera moves toward it. */
  origin: Point;
  plan: boolean;
  align: ImageAlign;
  activeHotspotId: string | null;
  onSelect: (hotspot: Hotspot) => void;
};

const EASE = [0.22, 0.7, 0.2, 1] as const;

/** Moves into the outgoing picture while the next one settles over it. */
export function SceneTransition({
  media,
  origin,
  plan,
  align,
  activeHotspotId,
  onSelect,
}: SceneTransitionProps) {
  return (
    <AnimatePresence initial={false} custom={origin}>
      <motion.div
        key={media?.src ?? "none"}
        className="absolute inset-0"
        variants={{
          leave: (toward: Point) => ({
            opacity: 0,
            scale: 1.16,
            transformOrigin: `${toward.x * 100}% ${toward.y * 100}%`,
            zIndex: 0,
            transition: {
              duration: 0.9,
              ease: EASE,
              zIndex: { duration: 0 },
              transformOrigin: { duration: 0 },
            },
          }),
        }}
        exit="leave"
      >
        {media ? (
          <ArrivingScene
            media={media}
            plan={plan}
            align={align}
            activeHotspotId={activeHotspotId}
            onSelect={onSelect}
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-paper text-ink">
            <p className="max-w-xs px-6 text-center text-sm leading-6 text-muted">
              {plan
                ? "No floor plan has been supplied for this residence."
                : "No image has been supplied for this view."}
            </p>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

function ArrivingScene({
  media,
  plan,
  align,
  activeHotspotId,
  onSelect,
}: Omit<SceneTransitionProps, "origin" | "media"> & { media: SceneMedia }) {
  const [loaded, setLoaded] = useState(false);

  const hotspots = (box: FittedImageBox, container: Size) =>
    media.hotspots.length > 0 ? (
      <HotspotLayer
        hotspots={media.hotspots}
        box={box}
        container={container}
        activeId={activeHotspotId}
        onSelect={onSelect}
      />
    ) : null;

  return (
    <motion.div
      className="h-full"
      initial={{ opacity: 0, scale: plan ? 1 : 1.06 }}
      animate={loaded ? { opacity: 1, scale: 1 } : undefined}
      transition={{ duration: plan ? 0.5 : 0.9, ease: EASE }}
    >
      <SceneStage
        src={media.src}
        alt={media.alt}
        fit={plan ? "contain" : "cover"}
        align={align}
        focalPoint={media.focalPoint}
        blend={plan}
        onReady={() => setLoaded(true)}
        className={`h-full w-full ${plan ? "bg-paper" : ""}`}
      >
        {hotspots}
      </SceneStage>
    </motion.div>
  );
}
