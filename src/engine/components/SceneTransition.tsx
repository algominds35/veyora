"use client";

import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { useState, type ReactNode } from "react";
import type { ImageAlign } from "../geometry";
import type { SceneMedia } from "../navigation";
import type { Point } from "../schema";
import { SceneStage, type StageFrame } from "./SceneStage";

type SceneTransitionProps = {
  media: SceneMedia | null;
  /** Where the buyer clicked, as a share of the frame. The camera moves toward it. */
  origin: Point;
  plan: boolean;
  align: ImageAlign;
  focusAnchor?: Point;
  focusCoverage?: number;
  pannable: boolean;
  onFrame: (frame: StageFrame) => void;
  overlay: ReactNode;
  children: (frame: StageFrame, still: boolean) => ReactNode;
};

const EASE = [0.3, 0.05, 0.15, 1] as const;

/** Moves into the outgoing picture while the next one settles over it. */
export function SceneTransition({ media, origin, plan, ...stage }: SceneTransitionProps) {
  return (
    <AnimatePresence initial={false} custom={origin}>
      <motion.div
        key={media?.src ?? "none"}
        className="absolute inset-0"
        variants={{
          leave: (toward: Point) => ({
            opacity: 0,
            scale: plan ? 1.9 : 1.3,
            transformOrigin: `${toward.x * 100}% ${toward.y * 100}%`,
            transition: {
              duration: 1,
              ease: EASE,
              transformOrigin: { duration: 0 },
            },
          }),
        }}
        exit="leave"
      >
        {media ? (
          <ArrivingScene media={media} plan={plan} {...stage} />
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
  children,
  ...stage
}: Omit<SceneTransitionProps, "origin" | "media"> & { media: SceneMedia }) {
  const [loaded, setLoaded] = useState(false);
  const present = useIsPresent();
  return (
    <motion.div
      // While pictures change, a press would land on something the buyer is not looking at.
      className={`h-full ${loaded && present ? "" : "pointer-events-none [&_*]:!pointer-events-none"}`}
      initial={{ opacity: 0, scale: plan ? 0.94 : 1.08 }}
      animate={loaded ? { opacity: 1, scale: 1 } : undefined}
      transition={{ duration: 1.1, ease: EASE, opacity: { duration: 0.7 } }}
    >
      <SceneStage
        src={media.src}
        alt={media.alt}
        fit={plan ? "contain" : "cover"}
        focalPoint={media.focalPoint}
        focus={media.focus}
        blend={plan}
        className={`h-full w-full ${plan ? "bg-paper" : "bg-ink"}`}
        onReady={() => setLoaded(true)}
        {...stage}
      >
        {children}
      </SceneStage>
    </motion.div>
  );
}
