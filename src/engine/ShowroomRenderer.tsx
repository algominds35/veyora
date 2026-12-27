"use client";

import { ImageCinematicShowroom } from "./modes/ImageCinematicShowroom";
import type { ShowroomConfig } from "./schema";
import { selectVisualizationMode } from "./visualization-mode";

type ShowroomRendererProps = {
  config: ShowroomConfig;
};

export function ShowroomRenderer({ config }: ShowroomRendererProps) {
  return (
    <ImageCinematicShowroom config={config} modeSelection={selectVisualizationMode(config)} />
  );
}
