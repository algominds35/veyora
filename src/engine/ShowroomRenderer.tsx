"use client";

import { ImageCinematicShowroom } from "./modes/ImageCinematicShowroom";
import { ModeBoundary } from "./modes/ModeBoundary";
import type { ShowroomConfig } from "./schema";
import { selectVisualizationMode } from "./visualization-mode";

type ShowroomRendererProps = {
  config: ShowroomConfig;
};

export function ShowroomRenderer({ config }: ShowroomRendererProps) {
  const selection = selectVisualizationMode(config);

  if (selection.mode === "realtime_3d") {
    return <ModeBoundary selection={selection} requested="realtime_3d" />;
  }

  if (selection.mode === "panorama") {
    return <ModeBoundary selection={selection} requested="panorama" />;
  }

  return <ImageCinematicShowroom config={config} modeSelection={selection} />;
}
