"use client";

import type { CSSProperties } from "react";
import { ImageCinematicShowroom } from "./modes/ImageCinematicShowroom";
import type { ShowroomConfig } from "./schema";
import { TEMPLATES } from "./templates";
import { selectVisualizationMode } from "./visualization-mode";

type ShowroomRendererProps = {
  config: ShowroomConfig;
};

export function ShowroomRenderer({ config }: ShowroomRendererProps) {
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
    <div style={theme} data-template={config.templateId}>
      <ImageCinematicShowroom config={config} modeSelection={selectVisualizationMode(config)} />
    </div>
  );
}
