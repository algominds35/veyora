"use client";

import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CAMERA_EASE_FRAMER, CAMERA_MS, motionMs } from "../camera";
import type { Point } from "../schema";
import { useReducedMotion } from "../use-reduced-motion";

export type Movement = {
  /** Where the buyer clicked, as a share of the frame. The camera moves toward it. */
  toward?: Point;
  /** Leaving a closer view for a wider one. */
  back: boolean;
  /** Direction of a room-to-room move, in the plan or the room order. */
  travel?: Point;
};

type SceneTransitionProps = {
  /** Scenes with the same key are one continuous view, so the camera moves inside it. */
  sceneKey: string;
  movement: Movement;
  onSettled?: () => void;
  children: (onReady: () => void) => ReactNode;
};

const CENTER: Point = { x: 0.5, y: 0.5 };

/** Moves into the place that was chosen, or back out of it, while the next scene settles over it. */
export function SceneTransition({ sceneKey, movement, onSettled, children }: SceneTransitionProps) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false} custom={{ ...movement, reduced }} onExitComplete={onSettled}>
      <motion.div
        key={sceneKey}
        className="absolute inset-0"
        variants={{
          leave: ({ toward, back, travel, reduced: calm }: Movement & { reduced: boolean }) => {
            const duration = motionMs(CAMERA_MS.travel, calm) / 1000;
            if (travel) {
              return {
                opacity: 0,
                x: `${-travel.x * 7}%`,
                y: `${-travel.y * 7}%`,
                scale: 1.04,
                transition: { duration, ease: CAMERA_EASE_FRAMER },
              };
            }
            return {
              opacity: 0,
              scale: back ? 0.9 : toward ? 1.7 : 1.08,
              transformOrigin: `${(toward ?? CENTER).x * 100}% ${(toward ?? CENTER).y * 100}%`,
              transition: { duration, ease: CAMERA_EASE_FRAMER, transformOrigin: { duration: 0 } },
            };
          },
        }}
        exit="leave"
      >
        <ArrivingScene back={movement.back} travel={movement.travel} reduced={reduced} onSettled={onSettled}>
          {children}
        </ArrivingScene>
      </motion.div>
    </AnimatePresence>
  );
}

function ArrivingScene({
  back,
  travel,
  reduced,
  onSettled,
  children,
}: {
  back: boolean;
  travel?: Point;
  reduced: boolean;
  onSettled?: () => void;
  children: SceneTransitionProps["children"];
}) {
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [settleFrom] = useState(back ? 1 : 1.06);
  const present = useIsPresent();
  const onReady = useCallback(() => setReady(true), []);
  const duration = motionMs(CAMERA_MS.travel, reduced) / 1000;

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 700);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !present) {
      return;
    }
    const timer = window.setTimeout(() => onSettled?.(), motionMs(CAMERA_MS.travel, reduced));
    return () => window.clearTimeout(timer);
  }, [ready, present, reduced, onSettled]);

  const initial = travel
    ? { opacity: 0, x: `${travel.x * 6}%`, y: `${travel.y * 6}%`, scale: 1.03 }
    : { opacity: 0, scale: settleFrom };

  return (
    <>
      <motion.div
        // While scenes change, a press would land on something the buyer is not looking at.
        className={`h-full ${ready && present ? "" : "pointer-events-none [&_*]:!pointer-events-none"}`}
        initial={reduced ? { opacity: 1, scale: 1, x: 0, y: 0 } : initial}
        animate={ready ? { opacity: 1, scale: 1, x: 0, y: 0 } : undefined}
        transition={{ duration, ease: CAMERA_EASE_FRAMER, opacity: { duration: motionMs(650, reduced) / 1000 } }}
      >
        {children(onReady)}
      </motion.div>
      {slow && !ready && present ? (
        <p role="status" className="absolute inset-0 flex items-center justify-center text-sm">
          <span className="rounded-sm bg-paper px-4 py-2.5 text-ink shadow-lg">Loading the view</span>
        </p>
      ) : null}
    </>
  );
}
