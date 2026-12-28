"use client";

import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { Point } from "../schema";

export type Movement = {
  /** Where the buyer clicked, as a share of the frame. The camera moves toward it. */
  toward?: Point;
  /** Leaving a closer view for a wider one. */
  back: boolean;
};

type SceneTransitionProps = {
  /** Scenes with the same key are one continuous view, so the camera moves inside it. */
  sceneKey: string;
  movement: Movement;
  children: (onReady: () => void) => ReactNode;
};

const EASE = [0.3, 0.05, 0.15, 1] as const;
const CENTER: Point = { x: 0.5, y: 0.5 };

/** Moves into the place that was chosen, or back out of it, while the next scene settles over it. */
export function SceneTransition({ sceneKey, movement, children }: SceneTransitionProps) {
  return (
    <AnimatePresence initial={false} custom={movement}>
      <motion.div
        key={sceneKey}
        className="absolute inset-0"
        variants={{
          leave: ({ toward, back }: Movement) => ({
            opacity: 0,
            scale: back ? 0.9 : toward ? 1.7 : 1.08,
            transformOrigin: `${(toward ?? CENTER).x * 100}% ${(toward ?? CENTER).y * 100}%`,
            transition: { duration: 0.95, ease: EASE, transformOrigin: { duration: 0 } },
          }),
        }}
        exit="leave"
      >
        <ArrivingScene back={movement.back}>{children}</ArrivingScene>
      </motion.div>
    </AnimatePresence>
  );
}

function ArrivingScene({ back, children }: { back: boolean; children: SceneTransitionProps["children"] }) {
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [settleFrom] = useState(back ? 1 : 1.06);
  const present = useIsPresent();
  const onReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 700);
    return () => clearTimeout(timer);
  }, []);

  return (
    <>
      <motion.div
        // While scenes change, a press would land on something the buyer is not looking at.
        className={`h-full ${ready && present ? "" : "pointer-events-none [&_*]:!pointer-events-none"}`}
        initial={{ opacity: 0, scale: settleFrom }}
        animate={ready ? { opacity: 1, scale: 1 } : undefined}
        transition={{ duration: 1.1, ease: EASE, opacity: { duration: 0.65 } }}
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
