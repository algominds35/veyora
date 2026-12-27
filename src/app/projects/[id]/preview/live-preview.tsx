"use client";

import { useEffect, useState } from "react";
import { showroomConfigSchema, type ShowroomConfig } from "@/engine/schema";
import { ShowroomRenderer } from "@/engine/ShowroomRenderer";
import { PREVIEW_MESSAGE, PREVIEW_READY } from "@/workspace/preview-message";

/** Follows edits made on the review screen without reloading or losing the current view. */
export function LivePreview({ initial }: { initial: ShowroomConfig }) {
  const [config, setConfig] = useState(initial);

  useEffect(() => {
    if (window.parent === window) {
      return;
    }
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.data?.type !== PREVIEW_MESSAGE) {
        return;
      }
      const next = showroomConfigSchema.safeParse(event.data.config);
      if (next.success) {
        setConfig(next.data);
      }
    };
    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: PREVIEW_READY }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // The current view can point at something an edit removed, so start again then.
  const structure = config.scenes.map((scene) => scene.id).join("|");
  return <ShowroomRenderer key={structure} config={config} />;
}
