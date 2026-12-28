"use client";

import { MotionConfig } from "framer-motion";
import { useRef, type CSSProperties } from "react";
import { ImageCinematicShowroom } from "./modes/ImageCinematicShowroom";
import type { ShowroomConfig } from "./schema";
import { TEMPLATES } from "./templates";
import { useFullscreen } from "./use-fullscreen";
import { selectVisualizationMode } from "./visualization-mode";

type ShowroomRendererProps = {
  config: ShowroomConfig;
  /** Fills its parent instead of the window, and leaves the page's own heading and landmarks alone. */
  embedded?: boolean;
};

/**
 * The frame is a size container: layouts inside respond to the space the showroom has, not to the
 * window, so the same showroom works as a page, in a panel and fullscreen.
 */
export function ShowroomRenderer({ config, embedded = false }: ShowroomRendererProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(frameRef);
  const { accent, ink, paper } = config.branding;
  const theme = {
    "--ink": ink,
    "--paper": paper,
    "--accent": accent,
    "--accent-soft": `color-mix(in oklab, ${accent} 38%, ${paper})`,
    "--muted": `color-mix(in oklab, ${ink} 66%, ${paper})`,
    "--line": `color-mix(in srgb, ${ink} 16%, transparent)`,
    "--font-display": `var(${TEMPLATES[config.templateId].displayFont})`,
  } as CSSProperties;

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={frameRef}
        style={theme}
        data-template={config.templateId}
        className={`overflow-hidden bg-ink [container-type:size] ${
          fullscreen.filled ? "fixed inset-0 z-50" : `relative w-full ${embedded ? "h-full" : "h-dvh"}`
        }`}
      >
        <ImageCinematicShowroom
          config={config}
          modeSelection={selectVisualizationMode(config)}
          embedded={embedded}
          fullscreen={fullscreen.active}
          onToggleFullscreen={() => void fullscreen.toggle()}
        />
      </div>
    </MotionConfig>
  );
}
